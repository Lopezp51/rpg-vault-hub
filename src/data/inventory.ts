import {
  normalizeEntityName,
  normalizeKey,
  parseWeightField,
  parseWeightUnit,
  slugify,
} from "./schema";
export { parseWeightField, parseWeightUnit };
import type {
  BackpackItemEntry,
  CharacterBackpackState,
  CurrencyPouch,
  InventoryContainer,
  InventoryItemCategory,
  InventoryItemOrigin,
  ItemRarity,
  ItemRecord,
  PcRecord,
  ResolvedInventoryItem,
  WeightUnit,
} from "./types";

export type InventoryCategoryFilter =
  | "all"
  | "equipment"
  | "consumable"
  | "magic"
  | "treasure";

export type InventorySortBy = "type" | "name" | "weight" | "rarity" | "value";

export const LB_TO_KG = 0.45359237;
export const DEFAULT_WEIGHT_UNIT: WeightUnit = "kg";
export const DEFAULT_CARRY_CAPACITY_LB = 120;
export const DEFAULT_CARRY_CAPACITY_KG = 60;
export const DEFAULT_ATTUNEMENT_MAX = 3;

export function convertWeight(
  weight: number,
  fromUnit: WeightUnit,
  toUnit: WeightUnit
): number {
  if (!Number.isFinite(weight) || weight <= 0) return 0;
  if (fromUnit === toUnit) return Math.round(weight * 100) / 100;
  const converted = fromUnit === "lb" ? weight * LB_TO_KG : weight / LB_TO_KG;
  return Math.round(converted * 100) / 100;
}

export function resolveItemWeightInUnit(
  weight: number | undefined,
  sourceUnit: WeightUnit | undefined,
  targetUnit: WeightUnit
): number {
  if (weight === undefined || !Number.isFinite(weight) || weight <= 0) return 0;
  return convertWeight(weight, sourceUnit ?? targetUnit, targetUnit);
}

export function convertBackpackWeightUnit(
  state: CharacterBackpackState,
  targetUnit: WeightUnit
): CharacterBackpackState {
  if (state.weightUnit === targetUnit) return state;
  const fromUnit = state.weightUnit;
  const roundCap = (val: number) =>
    Math.max(1, Math.round(convertWeight(val, fromUnit, targetUnit) * 10) / 10);

  return {
    ...state,
    weightUnit: targetUnit,
    carryCapacity: roundCap(state.carryCapacity),
    containers: state.containers.map((c) =>
      c.capacity !== undefined ? { ...c, capacity: roundCap(c.capacity) } : c
    ),
    items: state.items.map((item) => ({
      ...item,
      weight: convertWeight(item.weight, fromUnit, targetUnit),
    })),
  };
}

export const RARITY_ORDER: Record<ItemRarity, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  "very-rare": 3,
  legendary: 4,
  artifact: 5,
};

export const CATEGORY_SORT_ORDER: Record<InventoryItemCategory, number> = {
  weapon: 0,
  shield: 1,
  armor: 2,
  magic: 3,
  consumable: 4,
  quest: 5,
  treasure: 6,
  gear: 7,
};

export function isVideoMediaRef(ref: string | undefined): boolean {
  if (!ref) return false;
  return /\.(?:mp4|webm)(?:[?#]|$)/i.test(ref.trim());
}

export function isBackpackNoteFileName(fileName: string): boolean {
  const norm = normalizeKey(fileName);
  return (
    norm === "mochila" ||
    norm === "backpack" ||
    norm === "inventario" ||
    norm === "inventory" ||
    norm.endsWith(" - mochila") ||
    norm.endsWith(" - backpack")
  );
}

export function normalizeItemRarity(raw: unknown): ItemRarity {
  if (typeof raw !== "string") return "common";
  const norm = normalizeKey(raw).replace(/[_-]+/g, " ");
  if (norm === "artifact" || norm === "artefato") return "artifact";
  if (norm === "legendary" || norm === "lendario" || norm === "lendaria") {
    return "legendary";
  }
  if (
    norm === "very rare" ||
    norm === "muito raro" ||
    norm === "muito rara" ||
    norm === "veryrare"
  ) {
    return "very-rare";
  }
  if (norm === "rare" || norm === "raro" || norm === "rara") return "rare";
  if (norm === "uncommon" || norm === "incomum") return "uncommon";
  return "common";
}

export function normalizeItemCategory(raw: unknown): InventoryItemCategory {
  if (typeof raw !== "string") return "gear";
  const norm = normalizeKey(raw);
  if (
    /\b(weapon|arma|espada|sword|chicote|whip|lanca|spear|adaga|dagger|arco|bow|machado|axe|martelo|mace)\b/.test(
      norm
    )
  ) {
    return "weapon";
  }
  if (/\b(shield|escudo|broquel)\b/.test(norm)) return "shield";
  if (/\b(armor|armadura|couro|cota|malha|placas|elmo|capa|botas)\b/.test(norm)) {
    return "armor";
  }
  if (
    /\b(consumable|consumivel|pocao|potion|pergaminho|scroll|municao|ammo|flecha|racao|ration|tocha|torch|veneno|elixir)\b/.test(
      norm
    )
  ) {
    return "consumable";
  }
  if (
    /\b(quest|missao|chave|key|carta|pista|selo)\b/.test(norm)
  ) {
    return "quest";
  }
  if (
    /\b(treasure|tesouro|gema|gem|joia|moeda|arte|ouro|prata)\b/.test(norm)
  ) {
    return "treasure";
  }
  if (
    /\b(magic|magico|magica|reliquia|relic|anel|ring|amuleto|amulet|varinha|wand|cajado|staff|wondrous|maravilhoso)\b/.test(
      norm
    )
  ) {
    return "magic";
  }
  return "gear";
}

function toSafeNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const cleaned = value.trim().replace(",", ".");
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toNonNegInt(value: unknown, fallback = 0): number {
  return Math.max(0, Math.floor(toSafeNumber(value, fallback)));
}

export function createEmptyCurrency(): CurrencyPouch {
  return { pl: 0, po: 0, pp: 0, pc: 0 };
}

export function normalizeCurrencyPouch(raw: unknown): CurrencyPouch {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createEmptyCurrency();
  }
  const rec = raw as Record<string, unknown>;
  // Supports PT-BR (`pl/po/pp/pc`, `platina/ouro/prata/cobre`) and EN (`pp/gp/sp/cp`)
  const hasPtKeys =
    rec.pl !== undefined ||
    rec.po !== undefined ||
    rec.pc !== undefined ||
    rec.platina !== undefined ||
    rec.ouro !== undefined ||
    rec.prata !== undefined ||
    rec.cobre !== undefined;

  if (hasPtKeys) {
    return {
      pl: toNonNegInt(rec.pl ?? rec.platina, 0),
      po: toNonNegInt(rec.po ?? rec.ouro, 0),
      pp: toNonNegInt(rec.pp ?? rec.prata, 0),
      pc: toNonNegInt(rec.pc ?? rec.cobre, 0),
    };
  }
  return {
    pl: toNonNegInt(rec.pp, 0),
    po: toNonNegInt(rec.gp, 0),
    pp: toNonNegInt(rec.sp, 0),
    pc: toNonNegInt(rec.cp, 0),
  };
}

export function computeCurrencyTotalInPo(pouch: CurrencyPouch): number {
  const totalPc =
    pouch.pl * 1000 + pouch.po * 100 + pouch.pp * 10 + pouch.pc;
  return Math.round((totalPc / 100) * 100) / 100;
}

export function applyCurrencyDelta(
  pouch: CurrencyPouch,
  delta: Partial<CurrencyPouch>
): CurrencyPouch {
  return {
    pl: Math.max(0, Math.floor(pouch.pl + (delta.pl ?? 0))),
    po: Math.max(0, Math.floor(pouch.po + (delta.po ?? 0))),
    pp: Math.max(0, Math.floor(pouch.pp + (delta.pp ?? 0))),
    pc: Math.max(0, Math.floor(pouch.pc + (delta.pc ?? 0))),
  };
}

/**
 * Applies a net copper-piece purchase/deduction across denominations (making change
 * automatically from higher denominations when needed). Returns `null` if funds are insufficient.
 */
export function applyCurrencySpend(
  pouch: CurrencyPouch,
  spend: Partial<CurrencyPouch>
): CurrencyPouch | null {
  const costPc =
    toNonNegInt(spend.pl, 0) * 1000 +
    toNonNegInt(spend.po, 0) * 100 +
    toNonNegInt(spend.pp, 0) * 10 +
    toNonNegInt(spend.pc, 0);
  if (costPc <= 0) return { ...pouch };

  // Fast path: if every single denomination covers its own spend, preserve exact coins
  if (
    pouch.pl >= toNonNegInt(spend.pl, 0) &&
    pouch.po >= toNonNegInt(spend.po, 0) &&
    pouch.pp >= toNonNegInt(spend.pp, 0) &&
    pouch.pc >= toNonNegInt(spend.pc, 0)
  ) {
    return {
      pl: pouch.pl - toNonNegInt(spend.pl, 0),
      po: pouch.po - toNonNegInt(spend.po, 0),
      pp: pouch.pp - toNonNegInt(spend.pp, 0),
      pc: pouch.pc - toNonNegInt(spend.pc, 0),
    };
  }

  const totalPc =
    pouch.pl * 1000 + pouch.po * 100 + pouch.pp * 10 + pouch.pc;
  if (costPc > totalPc) return null;

  let rem = totalPc - costPc;
  // Preserve existing platinum when possible; roll remainder cleanly into PO / PP / PC
  const pl = Math.min(pouch.pl, Math.floor(rem / 1000));
  rem -= pl * 1000;
  const po = Math.floor(rem / 100);
  rem -= po * 100;
  const pp = Math.floor(rem / 10);
  rem -= pp * 10;
  const pc = rem;
  return { pl, po, pp, pc };
}

/**
 * Consolidates loose copper/silver upwards (10 PC -> 1 PP, 10 PP -> 1 PO)
 * without converting gold into platinum unless platinum already overflowed.
 */
export function optimizeCurrencyChange(pouch: CurrencyPouch): CurrencyPouch {
  let pc = Math.max(0, Math.floor(pouch.pc));
  let pp = Math.max(0, Math.floor(pouch.pp));
  let po = Math.max(0, Math.floor(pouch.po));
  const pl = Math.max(0, Math.floor(pouch.pl));

  if (pc >= 10) {
    pp += Math.floor(pc / 10);
    pc = pc % 10;
  }
  if (pp >= 10) {
    po += Math.floor(pp / 10);
    pp = pp % 10;
  }
  return { pl, po, pp, pc };
}

export function createDefaultContainers(): InventoryContainer[] {
  return [
    {
      id: "backpack",
      name: "Mochila",
      kind: "backpack",
      countsTowardCarry: true,
    },
  ];
}

function normalizeContainer(raw: unknown): InventoryContainer | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const name = typeof rec.name === "string" ? rec.name.trim() : "";
  if (!name) return null;
  const id =
    typeof rec.id === "string" && rec.id.trim()
      ? rec.id.trim()
      : slugify(name);
  const rawKind = typeof rec.kind === "string" ? rec.kind.trim() : "backpack";
  const kind: InventoryContainer["kind"] =
    rawKind === "mount" ||
    rawKind === "bag-of-holding" ||
    rawKind === "stash"
      ? rawKind
      : "backpack";
  const capacity =
    rec.capacity !== undefined && toSafeNumber(rec.capacity, 0) > 0
      ? Math.round(toSafeNumber(rec.capacity, 0) * 10) / 10
      : undefined;
  const countsTowardCarry =
    typeof rec.countsTowardCarry === "boolean"
      ? rec.countsTowardCarry
      : kind === "backpack";
  return { id, name, kind, capacity, countsTowardCarry };
}

function normalizeItemEntry(
  raw: unknown,
  fallbackContainerId: string,
  idx: number
): BackpackItemEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const name = typeof rec.name === "string" ? rec.name.trim() : "";
  const ref = typeof rec.ref === "string" && rec.ref.trim() ? rec.ref.trim() : undefined;
  if (!name && !ref) return null;

  const fallbackName = ref
    ? ref.split("/").pop()?.replace(/\.md$/i, "") ?? "Item"
    : "Item";
  const resolvedName = name || fallbackName;
  const id =
    typeof rec.id === "string" && rec.id.trim()
      ? rec.id.trim()
      : `${slugify(resolvedName)}-${idx + 1}`;

  const rawReset = typeof rec.chargesReset === "string" ? rec.chargesReset : undefined;
  const chargesReset: BackpackItemEntry["chargesReset"] =
    rawReset === "short" ||
    rawReset === "long" ||
    rawReset === "dawn" ||
    rawReset === "manual"
      ? rawReset
      : undefined;

  const chargesMax =
    rec.chargesMax !== undefined && toSafeNumber(rec.chargesMax, 0) > 0
      ? Math.floor(toSafeNumber(rec.chargesMax, 0))
      : undefined;
  const chargesUsed =
    chargesMax !== undefined
      ? Math.min(chargesMax, Math.max(0, Math.floor(toSafeNumber(rec.chargesUsed, 0))))
      : undefined;

  return {
    id,
    ref,
    name: resolvedName,
    category: normalizeItemCategory(rec.category),
    rarity: normalizeItemRarity(rec.rarity),
    quantity: Math.max(1, Math.floor(toSafeNumber(rec.quantity, 1))),
    weight: Math.max(0, Math.round(toSafeNumber(rec.weight, 0) * 100) / 100),
    value: typeof rec.value === "string" && rec.value.trim() ? rec.value.trim() : undefined,
    stat: typeof rec.stat === "string" && rec.stat.trim() ? rec.stat.trim() : undefined,
    attackBonus:
      typeof rec.attackBonus === "string" && rec.attackBonus.trim()
        ? rec.attackBonus.trim()
        : typeof rec.attack_bonus === "string" && rec.attack_bonus.trim()
        ? rec.attack_bonus.trim()
        : typeof rec.attackBonus === "number" && Number.isFinite(rec.attackBonus)
        ? (rec.attackBonus >= 0 ? `+${rec.attackBonus}` : String(rec.attackBonus))
        : undefined,
    damageType:
      typeof rec.damageType === "string" && rec.damageType.trim()
        ? rec.damageType.trim()
        : typeof rec.damage_type === "string" && rec.damage_type.trim()
        ? rec.damage_type.trim()
        : undefined,
    slot: typeof rec.slot === "string" && rec.slot.trim() ? rec.slot.trim() : undefined,
    equipped: Boolean(rec.equipped),
    requiresAttunement:
      rec.requiresAttunement !== undefined
        ? Boolean(rec.requiresAttunement)
        : undefined,
    attuned: Boolean(rec.attuned),
    isQuestRelic: Boolean(rec.isQuestRelic) || undefined,
    chargesMax,
    chargesUsed,
    chargesReset,
    containerId:
      typeof rec.containerId === "string" && rec.containerId.trim()
        ? rec.containerId.trim()
        : fallbackContainerId,
    image: typeof rec.image === "string" && rec.image.trim() ? rec.image.trim() : undefined,
    flavor: typeof rec.flavor === "string" && rec.flavor.trim() ? rec.flavor.trim() : undefined,
    description:
      typeof rec.description === "string" && rec.description.trim()
        ? rec.description.trim()
        : undefined,
  };
}

export function normalizeBackpackState(
  raw: unknown,
  fallbackUnit: WeightUnit = DEFAULT_WEIGHT_UNIT
): CharacterBackpackState {
  const rec =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const weightUnit: WeightUnit =
    rec.weight_unit === "kg" || rec.weightUnit === "kg"
      ? "kg"
      : rec.weight_unit === "lb" || rec.weightUnit === "lb"
      ? "lb"
      : fallbackUnit;

  const defaultCap =
    weightUnit === "kg" ? DEFAULT_CARRY_CAPACITY_KG : DEFAULT_CARRY_CAPACITY_LB;
  const carryCapacity = Math.max(
    1,
    Math.round(
      toSafeNumber(rec.carry_capacity ?? rec.carryCapacity, defaultCap) * 10
    ) / 10
  );
  const attunementMax = Math.max(
    1,
    Math.min(
      10,
      Math.floor(
        toSafeNumber(
          rec.attunement_max ?? rec.attunementMax,
          DEFAULT_ATTUNEMENT_MAX
        )
      )
    )
  );

  const rawContainers = Array.isArray(rec.containers) ? rec.containers : [];
  const containers: InventoryContainer[] = [];
  const seenContainers = new Set<string>();
  for (const entry of rawContainers) {
    const norm = normalizeContainer(entry);
    if (norm && !seenContainers.has(norm.id)) {
      seenContainers.add(norm.id);
      containers.push(norm);
    }
  }
  if (!seenContainers.has("backpack")) {
    containers.unshift(...createDefaultContainers());
    seenContainers.add("backpack");
  }

  const rawItems = Array.isArray(rec.items) ? rec.items : [];
  const items: BackpackItemEntry[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const norm = normalizeItemEntry(rawItems[i], "backpack", i);
    if (norm) {
      if (!seenContainers.has(norm.containerId)) {
        norm.containerId = "backpack";
      }
      items.push(norm);
    }
  }

  const currency = normalizeCurrencyPouch(rec.currency ?? rec.moedas);

  return {
    weightUnit,
    carryCapacity,
    attunementMax,
    currency,
    containers,
    items,
  };
}

export function serializeBackpackState(
  state: CharacterBackpackState
): Record<string, unknown> {
  return {
    weight_unit: state.weightUnit,
    carry_capacity: state.carryCapacity,
    attunement_max: state.attunementMax,
    currency: {
      pl: state.currency.pl,
      po: state.currency.po,
      pp: state.currency.pp,
      pc: state.currency.pc,
    },
    containers: state.containers.map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      ...(c.capacity !== undefined ? { capacity: c.capacity } : {}),
      countsTowardCarry: c.countsTowardCarry,
    })),
    items: state.items.map((item) => {
      const out: Record<string, unknown> = {
        id: item.id,
        name: item.name,
        category: item.category,
        rarity: item.rarity,
        quantity: item.quantity,
        weight: item.weight,
        equipped: item.equipped,
        containerId: item.containerId,
      };
      if (item.ref) out.ref = item.ref;
      if (item.value) out.value = item.value;
      if (item.stat) out.stat = item.stat;
      if (item.attackBonus) out.attackBonus = item.attackBonus;
      if (item.damageType) out.damageType = item.damageType;
      if (item.slot) out.slot = item.slot;
      if (item.requiresAttunement) out.requiresAttunement = true;
      if (item.attuned) out.attuned = true;
      if (item.isQuestRelic) out.isQuestRelic = true;
      if (item.chargesMax !== undefined) out.chargesMax = item.chargesMax;
      if (item.chargesUsed !== undefined) out.chargesUsed = item.chargesUsed;
      if (item.chargesReset) out.chargesReset = item.chargesReset;
      if (item.image) out.image = item.image;
      if (item.flavor) out.flavor = item.flavor;
      if (item.description) out.description = item.description;
      return out;
    }),
  };
}

/**
 * Resolves the 3-layer hybrid inventory for a character:
 * 1. Global Compendium items (`Suplementos/Itens/` — referenced via `ref`)
 * 2. Campaign Relic/Item notes (`Campanhas/.../Itens/` — via `ref` OR auto-linked by `holder`)
 * 3. Quick inline items stored directly in `Mochila.md`
 */
export function resolveBackpackItems(
  state: CharacterBackpackState,
  pc: Pick<PcRecord, "title" | "campaignSlug">,
  allItems: readonly ItemRecord[]
): ResolvedInventoryItem[] {
  const byPath = new Map<string, ItemRecord>();
  const byNormName = new Map<string, ItemRecord>();
  for (const rec of allItems) {
    byPath.set(rec.path, rec);
    const norm = normalizeEntityName(rec.title);
    if (norm && !byNormName.has(norm)) {
      byNormName.set(norm, rec);
    }
  }

  const resolved: ResolvedInventoryItem[] = [];
  const referencedPaths = new Set<string>();

  for (const entry of state.items) {
    const linked = entry.ref
      ? byPath.get(entry.ref) ?? byNormName.get(normalizeEntityName(entry.ref))
      : undefined;

    if (linked) {
      referencedPaths.add(linked.path);
      const origin: InventoryItemOrigin =
        linked.isGlobal || !linked.campaignSlug ? "compendium" : "campaign";
      const linkedCategory = linked.category
        ? normalizeItemCategory(linked.category)
        : entry.category;
      const linkedRarity = linked.rarity
        ? normalizeItemRarity(linked.rarity)
        : entry.rarity;
      const linkedWeight = resolveItemWeightInUnit(
        linked.weight,
        linked.weightUnit,
        state.weightUnit
      );
      resolved.push({
        ...entry,
        name: entry.name || linked.title,
        category: entry.category !== "gear" ? entry.category : linkedCategory,
        rarity: entry.rarity !== "common" ? entry.rarity : linkedRarity,
        weight: entry.weight > 0 ? entry.weight : linkedWeight,
        value: entry.value ?? linked.value,
        stat: entry.stat ?? linked.stat,
        slot: entry.slot ?? linked.slot,
        requiresAttunement:
          entry.requiresAttunement ?? linked.attunement ?? undefined,
        chargesMax: entry.chargesMax ?? linked.charges,
        chargesReset: entry.chargesReset ?? linked.chargesReset,
        image: entry.image ?? linked.cover,
        description: entry.description ?? (linked.bodyExcerpt || undefined),
        origin,
        notePath: linked.path,
      });
    } else {
      resolved.push({
        ...entry,
        origin: "quick",
      });
    }
  }

  // Auto-include campaign items whose `holder` matches this character
  const pcNorm = normalizeEntityName(pc.title);
  if (pcNorm) {
    for (const itemRec of allItems) {
      if (referencedPaths.has(itemRec.path)) continue;
      if (
        pc.campaignSlug &&
        itemRec.campaignSlug &&
        itemRec.campaignSlug !== pc.campaignSlug
      ) {
        continue;
      }
      if (!itemRec.holder) continue;
      if (normalizeEntityName(itemRec.holder) !== pcNorm) continue;

      const origin: InventoryItemOrigin =
        itemRec.isGlobal || !itemRec.campaignSlug ? "compendium" : "campaign";
      resolved.push({
        id: `linked:${itemRec.path}`,
        ref: itemRec.path,
        name: itemRec.title,
        category: normalizeItemCategory(itemRec.category),
        rarity: normalizeItemRarity(itemRec.rarity),
        quantity: 1,
        weight: resolveItemWeightInUnit(
          itemRec.weight,
          itemRec.weightUnit,
          state.weightUnit
        ),
        value: itemRec.value,
        stat: itemRec.stat,
        slot: itemRec.slot,
        equipped: false,
        requiresAttunement: itemRec.attunement,
        attuned: false,
        isQuestRelic:
          normalizeItemCategory(itemRec.category) === "quest" ||
          origin === "campaign" ||
          undefined,
        chargesMax: itemRec.charges,
        chargesUsed: itemRec.charges ? 0 : undefined,
        chargesReset: itemRec.chargesReset,
        containerId: "backpack",
        image: itemRec.cover,
        description: itemRec.bodyExcerpt || undefined,
        origin,
        notePath: itemRec.path,
        autoLinked: true,
      });
    }
  }

  return resolved;
}

export function computeContainerWeight(
  items: readonly ResolvedInventoryItem[],
  containerId: string
): number {
  let sum = 0;
  for (const item of items) {
    if (item.equipped) continue;
    if (item.containerId !== containerId) continue;
    sum += item.weight * item.quantity;
  }
  return Math.round(sum * 100) / 100;
}

export function computeCarryLoad(
  items: readonly ResolvedInventoryItem[],
  containers: readonly InventoryContainer[],
  carryCapacity: number
): {
  carriedWeight: number;
  capacity: number;
  percent: number;
  status: "normal" | "heavy" | "overloaded";
} {
  const carryContainerIds = new Set(
    containers.filter((c) => c.countsTowardCarry).map((c) => c.id)
  );
  let sum = 0;
  for (const item of items) {
    if (item.equipped || carryContainerIds.has(item.containerId)) {
      sum += item.weight * item.quantity;
    }
  }
  const carriedWeight = Math.round(sum * 100) / 100;
  const safeCap = Math.max(1, carryCapacity);
  const percent = Math.round((carriedWeight / safeCap) * 100);
  const status: "normal" | "heavy" | "overloaded" =
    carriedWeight > safeCap
      ? "overloaded"
      : percent > 66
      ? "heavy"
      : "normal";
  return { carriedWeight, capacity: safeCap, percent, status };
}

export function countAttunedItems(
  items: readonly ResolvedInventoryItem[]
): number {
  return items.filter((item) => Boolean(item.attuned)).length;
}

export function parseGoldValueNumeric(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.trim().toLowerCase();
  const numMatch = cleaned.match(/([\d.,]+)/);
  if (!numMatch) return 0;
  // Handle Brazilian thousands separator (e.g. "2.500") vs decimal ("1,5")
  let numStr = numMatch[1];
  if (/^\d{1,3}(\.\d{3})+$/.test(numStr)) {
    numStr = numStr.replace(/\./g, "");
  } else {
    numStr = numStr.replace(",", ".");
  }
  const value = Number(numStr);
  if (!Number.isFinite(value)) return 0;
  if (/\b(pl|pp)\b/.test(cleaned) && !/\bprata\b/.test(cleaned)) {
    return value * 10;
  }
  if (/\b(sp|prata)\b/.test(cleaned)) return value * 0.1;
  if (/\b(pc|cp|cobre)\b/.test(cleaned)) return value * 0.01;
  return value;
}

export function matchesInventoryCategoryFilter(
  item: ResolvedInventoryItem,
  filter: InventoryCategoryFilter
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "equipment":
      return (
        item.category === "weapon" ||
        item.category === "armor" ||
        item.category === "shield" ||
        item.category === "gear"
      );
    case "consumable":
      return item.category === "consumable";
    case "magic":
      return (
        item.category === "magic" ||
        item.rarity !== "common" ||
        Boolean(item.requiresAttunement) ||
        Boolean(item.attuned)
      );
    case "treasure":
      return (
        item.category === "treasure" ||
        item.category === "quest" ||
        Boolean(item.isQuestRelic)
      );
  }
}

export function filterAndSortInventoryItems(
  items: readonly ResolvedInventoryItem[],
  options: {
    containerId?: string;
    equippedOnly?: boolean;
    categoryFilter: InventoryCategoryFilter;
    query: string;
    sortBy: InventorySortBy;
  }
): ResolvedInventoryItem[] {
  const q = options.query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (options.equippedOnly) {
      if (!item.equipped) return false;
    } else if (options.containerId) {
      if (item.equipped || item.containerId !== options.containerId) {
        return false;
      }
    }
    if (!matchesInventoryCategoryFilter(item, options.categoryFilter)) {
      return false;
    }
    if (q) {
      const hay = [
        item.name,
        item.slot,
        item.stat,
        item.value,
        item.flavor,
        item.description,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    switch (options.sortBy) {
      case "name":
        return a.name.localeCompare(b.name);
      case "weight":
        return b.weight * b.quantity - a.weight * a.quantity || a.name.localeCompare(b.name);
      case "rarity":
        return RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity] || a.name.localeCompare(b.name);
      case "value":
        return (
          parseGoldValueNumeric(b.value) - parseGoldValueNumeric(a.value) ||
          a.name.localeCompare(b.name)
        );
      case "type":
      default:
        return (
          CATEGORY_SORT_ORDER[a.category] - CATEGORY_SORT_ORDER[b.category] ||
          RARITY_ORDER[b.rarity] - RARITY_ORDER[a.rarity] ||
          a.name.localeCompare(b.name)
        );
    }
  });
}

/**
 * Extracts initial starter equipment, mount container, and currency from a
 * TTRPG UI Toolkit `Ficha.md` note when initializing a character's `Mochila.md`
 * for the very first time (zero duplication, respects existing sheet gear!).
 */
export function buildStarterBackpackFromSheet(
  sheetFrontmatter: Record<string, unknown> | undefined,
  sheetBody: string,
  weightUnit: WeightUnit = DEFAULT_WEIGHT_UNIT
): CharacterBackpackState {
  const containers = createDefaultContainers();
  const items: BackpackItemEntry[] = [];
  const currency = normalizeCurrencyPouch(sheetFrontmatter);

  // Detect mount line e.g. `- **Montaria:** Agro (égua negra celestial)`
  const mountMatch = sheetBody.match(
    /^\s*[-*]\s*\*\*Montaria:\*\*\s*([^\r\n]+)/im
  );
  if (mountMatch) {
    const rawMount = mountMatch[1].trim();
    const mountName = rawMount.split(/[(-]/)[0]?.trim() || "Montaria";
    containers.push({
      id: `mount-${slugify(mountName)}`,
      name: `Alforje — ${mountName}`,
      kind: "mount",
      capacity: weightUnit === "kg" ? 120 : 240,
      countsTowardCarry: false,
    });
  }

  // Extract weapons from ```weapons``` fenced code block
  const weaponsBlock = sheetBody.match(/```weapons\r?\n([\s\S]*?)```/i);
  if (weaponsBlock) {
    const lines = weaponsBlock[1].split(/\r?\n/);
    let curName = "";
    let curDamage = "";
    const flushWeapon = () => {
      if (!curName) return;
      const isFirst = items.filter((i) => i.category === "weapon").length === 0;
      items.push({
        id: `weapon-${slugify(curName)}`,
        name: curName,
        category: "weapon",
        rarity: "common",
        quantity: 1,
        weight: weightUnit === "kg" ? 1 : 2,
        stat: curDamage || undefined,
        slot: isFirst ? "Mão Principal" : "Reserva (Cinturão)",
        equipped: true,
        containerId: "backpack",
      });
      curName = "";
      curDamage = "";
    };
    for (const line of lines) {
      const nameM = line.match(/^\s*-\s*name:\s*["']?([^"'\r\n]+?)["']?\s*$/i);
      if (nameM) {
        flushWeapon();
        curName = nameM[1].trim();
        continue;
      }
      const dmgM = line.match(/^\s*damage:\s*["']?([^"'\r\n]+?)["']?\s*$/i);
      if (dmgM) {
        curDamage = dmgM[1].trim();
      }
    }
    flushWeapon();
  }

  // Detect shield line e.g. `- **Escudo:** Rebuke MK II`
  const shieldMatch = sheetBody.match(
    /^\s*[-*]\s*\*\*Escudo:\*\*\s*([^\r\n]+)/im
  );
  if (shieldMatch) {
    const shieldName = shieldMatch[1].trim();
    items.push({
      id: `shield-${slugify(shieldName)}`,
      name: shieldName.toLowerCase().includes("escudo")
        ? shieldName
        : `Escudo ${shieldName}`,
      category: "shield",
      rarity: "common",
      quantity: 1,
      weight: weightUnit === "kg" ? 3 : 6,
      stat: "+2 CA",
      slot: "Mão Secundária",
      equipped: true,
      containerId: "backpack",
    });
  }

  // Detect armor line e.g. `- **Armadura:** Couro forte`
  const armorMatch = sheetBody.match(
    /^\s*[-*]\s*\*\*Armadura:\*\*\s*([^\r\n]+)/im
  );
  if (armorMatch) {
    const armorName = armorMatch[1].trim();
    items.push({
      id: `armor-${slugify(armorName)}`,
      name: armorName,
      category: "armor",
      rarity: "common",
      quantity: 1,
      weight: weightUnit === "kg" ? 5 : 10,
      slot: "Armadura",
      equipped: true,
      containerId: "backpack",
    });
  }

  return {
    weightUnit,
    carryCapacity:
      weightUnit === "kg" ? DEFAULT_CARRY_CAPACITY_KG : DEFAULT_CARRY_CAPACITY_LB,
    attunementMax: DEFAULT_ATTUNEMENT_MAX,
    currency,
    containers,
    items,
  };
}
