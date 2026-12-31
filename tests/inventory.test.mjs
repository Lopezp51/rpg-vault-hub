import test from "node:test";
import assert from "node:assert/strict";
import {
  applyCurrencyDelta,
  applyCurrencySpend,
  buildStarterBackpackFromSheet,
  computeCarryLoad,
  computeContainerWeight,
  computeCurrencyTotalInPo,
  convertBackpackWeightUnit,
  convertWeight,
  countAttunedItems,
  filterAndSortInventoryItems,
  isBackpackNoteFileName,
  isVideoMediaRef,
  normalizeBackpackState,
  normalizeCurrencyPouch,
  optimizeCurrencyChange,
  parseGoldValueNumeric,
  parseWeightField,
  resolveBackpackItems,
  resolveItemWeightInUnit,
  serializeBackpackState,
} from "../src/data/inventory.ts";
import { parseEntityFromNote, parseEntityType } from "../src/data/schema.ts";
import { DEFAULT_SETTINGS } from "../src/data/settings.ts";

test("schema ignores dedicated backpack notes and parses rich ItemRecord fields", () => {
  assert.equal(
    parseEntityType(
      { type: "backpack", backpack_for: "[[Cassandra]]" },
      "Mochila",
      "Campanhas/Strahd/PCs/Cassandra"
    ),
    null
  );
  assert.equal(isBackpackNoteFileName("Mochila"), true);
  assert.equal(isBackpackNoteFileName("Cassandra - Mochila"), true);
  assert.equal(isBackpackNoteFileName("Quotes"), false);

  const globalItem = parseEntityFromNote({
    path: "Suplementos/Itens/Escudo Rebuke MK II.md",
    fileName: "Escudo Rebuke MK II",
    folder: "Suplementos/Itens",
    mtime: 100,
    frontmatter: {
      type: "item",
      title: "Escudo Rebuke MK II",
      rarity: "rare",
      category: "shield",
      weight: 6,
      value: "2.500 PO",
      stat: "+2 CA",
      slot: "Mão Secundária",
      attunement: true,
      charges: 1,
      charges_reset: "short",
      cover: "assets/_itens/rebuke.gif",
    },
    body: "# Escudo Rebuke MK II\n\nForjado em aco lunar.",
  });

  assert.ok(globalItem && globalItem.type === "item");
  assert.equal(globalItem.isGlobal, true);
  assert.equal(globalItem.weight, 6);
  assert.equal(globalItem.value, "2.500 PO");
  assert.equal(globalItem.stat, "+2 CA");
  assert.equal(globalItem.attunement, true);
  assert.equal(globalItem.charges, 1);
  assert.equal(globalItem.chargesReset, "short");
  assert.equal(globalItem.cover, "assets/_itens/rebuke.gif");
  assert.deepEqual(globalItem.extraFrontmatterKeys, []);
});

test("currency math handles PT-BR/EN normalization, delta, automatic change spend, and optimization", () => {
  const pt = normalizeCurrencyPouch({ platina: 1, ouro: 21, prata: 6, cobre: 5 });
  assert.deepEqual(pt, { pl: 1, po: 21, pp: 6, pc: 5 });
  assert.equal(computeCurrencyTotalInPo(pt), 31.65);

  const en = normalizeCurrencyPouch({ pp: 2, gp: 10, sp: 4, cp: 0 });
  assert.deepEqual(en, { pl: 2, po: 10, pp: 4, pc: 0 });

  const afterDelta = applyCurrencyDelta(pt, { po: -5, pp: 14 });
  assert.deepEqual(afterDelta, { pl: 1, po: 16, pp: 20, pc: 5 });

  const optimized = optimizeCurrencyChange({ pl: 0, po: 2, pp: 15, pc: 24 });
  assert.deepEqual(optimized, { pl: 0, po: 3, pp: 7, pc: 4 });

  // Spending 8 PP when player only has 6 PP borrows cleanly from PO
  const afterSpend = applyCurrencySpend(
    { pl: 0, po: 21, pp: 6, pc: 0 },
    { pp: 8 }
  );
  assert.deepEqual(afterSpend, { pl: 0, po: 20, pp: 8, pc: 0 });

  // Insufficient funds returns null
  assert.equal(
    applyCurrencySpend({ pl: 0, po: 1, pp: 0, pc: 0 }, { po: 5 }),
    null
  );
});

test("3-layer backpack resolution merges Compendium, auto-linked Campaign Relics, and Quick items + carry weight", () => {
  const rawState = normalizeBackpackState({
    weight_unit: "lb",
    carry_capacity: 120,
    attunement_max: 3,
    currency: { pl: 0, po: 21, pp: 6, pc: 0 },
    containers: [
      { id: "backpack", name: "Mochila", kind: "backpack", countsTowardCarry: true },
      { id: "mount-agro", name: "Alforje — Agro", kind: "mount", capacity: 240, countsTowardCarry: false },
    ],
    items: [
      {
        id: "escudo-1",
        ref: "Suplementos/Itens/Escudo Rebuke MK II.md",
        name: "Escudo Rebuke MK II",
        category: "shield",
        rarity: "rare",
        quantity: 1,
        weight: 6,
        equipped: true,
        attuned: true,
        containerId: "backpack",
      },
      {
        id: "pocao-1",
        name: "Poção de Cura",
        category: "consumable",
        rarity: "common",
        quantity: 3,
        weight: 0.5,
        equipped: false,
        containerId: "backpack",
      },
      {
        id: "tenda-agro",
        name: "Tenda de Viagem",
        category: "gear",
        rarity: "common",
        quantity: 1,
        weight: 20,
        equipped: false,
        containerId: "mount-agro",
      },
    ],
  });

  const allItems = [
    {
      id: "Suplementos/Itens/Escudo Rebuke MK II.md",
      path: "Suplementos/Itens/Escudo Rebuke MK II.md",
      fileName: "Escudo Rebuke MK II",
      folder: "Suplementos/Itens",
      type: "item",
      title: "Escudo Rebuke MK II",
      campaign: "",
      campaignSlug: "",
      rarity: "rare",
      category: "shield",
      weight: 6,
      value: "2.500 PO",
      stat: "+2 CA",
      attunement: true,
      isGlobal: true,
      gallery: [],
      gmOnly: false,
      tags: [],
      mtime: 1,
      bodyExcerpt: "Forjado em aco lunar.",
      rawBody: "",
      wikilinks: [],
      extraFrontmatterKeys: [],
    },
    {
      id: "Campanhas/Strahd/Itens/Amuleto da Crossandra.md",
      path: "Campanhas/Strahd/Itens/Amuleto da Crossandra.md",
      fileName: "Amuleto da Crossandra",
      folder: "Campanhas/Strahd/Itens",
      type: "item",
      title: "Amuleto da Crossandra",
      campaign: "Curse of Strahd — Era de Ouro",
      campaignSlug: "curse-of-strahd-era-de-ouro",
      holder: "Cassandra",
      rarity: "very-rare",
      category: "magic",
      weight: 1,
      attunement: true,
      gallery: [],
      gmOnly: false,
      tags: [],
      mtime: 1,
      bodyExcerpt: "Reliquia de flor ardente.",
      rawBody: "",
      wikilinks: [],
      extraFrontmatterKeys: [],
    },
  ];

  const resolved = resolveBackpackItems(
    rawState,
    { title: "Cassandra", campaignSlug: "curse-of-strahd-era-de-ouro" },
    allItems
  );

  assert.equal(resolved.length, 4);
  const shield = resolved.find((i) => i.name === "Escudo Rebuke MK II");
  assert.equal(shield?.origin, "compendium");
  assert.equal(shield?.value, "2.500 PO");
  assert.equal(shield?.stat, "+2 CA");

  const amulet = resolved.find((i) => i.name === "Amuleto da Crossandra");
  assert.equal(amulet?.origin, "campaign");
  assert.equal(amulet?.autoLinked, true);

  const potion = resolved.find((i) => i.name === "Poção de Cura");
  assert.equal(potion?.origin, "quick");

  // Carry load excludes Agro saddlebag (20 lb) and counts Equipped (6) + Backpack (1.5 + 1) = 8.5 lb
  const load = computeCarryLoad(resolved, rawState.containers, rawState.carryCapacity);
  assert.equal(load.carriedWeight, 8.5);
  assert.equal(load.status, "normal");

  assert.equal(computeContainerWeight(resolved, "mount-agro"), 20);
  assert.equal(countAttunedItems(resolved), 1);

  // Sorting & filtering
  const magicOnly = filterAndSortInventoryItems(resolved, {
    categoryFilter: "magic",
    query: "",
    sortBy: "rarity",
  });
  assert.equal(magicOnly.length, 2);
  assert.equal(magicOnly[0].name, "Amuleto da Crossandra");

  // Round-trip serialization
  const serialized = serializeBackpackState(rawState);
  const reparsed = normalizeBackpackState(serialized);
  assert.equal(reparsed.items.length, 3);
  assert.equal(reparsed.containers.length, 2);
  assert.equal(parseGoldValueNumeric("2.500 PO"), 2500);
  assert.equal(isVideoMediaRef("assets/items/sword.mp4"), true);
  assert.equal(isVideoMediaRef("assets/items/sword.gif"), false);
});

test("buildStarterBackpackFromSheet extracts weapons, shield, armor, mount container, and currency", () => {
  const starter = buildStarterBackpackFromSheet(
    { platina: 0, ouro: 21, prata: 6, cobre: 0 },
    [
      "```weapons",
      "items:",
      "  - name: Chicote",
      "    damage: 1d4",
      "  - name: Espada Curta",
      "    damage: 1d6",
      "```",
      "- **Escudo:** Rebuke MK II",
      "- **Armadura:** Couro Batido",
      "- **Montaria:** Agro (egua negra celestial)",
    ].join("\n")
  );

  assert.deepEqual(starter.currency, { pl: 0, po: 21, pp: 6, pc: 0 });
  assert.equal(starter.containers.length, 2);
  assert.equal(starter.containers[1].name, "Alforje — Agro");
  assert.equal(starter.containers[1].countsTowardCarry, false);
  assert.equal(starter.items.length, 4);
  assert.equal(starter.weightUnit, "kg");
  assert.equal(starter.carryCapacity, 60);
  assert.equal(starter.containers[1].capacity, 120);
  assert.equal(starter.items[0].slot, "Mão Principal");
  assert.equal(starter.items[1].slot, "Reserva (Cinturão)");
  assert.equal(starter.items[2].name, "Escudo Rebuke MK II");
});

test("weight defaults to kg and auto-converts lb/kg/g across item notes and backpacks", () => {
  assert.equal(DEFAULT_SETTINGS.weightUnit, "kg");

  assert.deepEqual(parseWeightField("6 lb"), { weight: 6, weightUnit: "lb" });
  assert.deepEqual(parseWeightField("2,5 kg"), { weight: 2.5, weightUnit: "kg" });
  assert.deepEqual(parseWeightField("500 g"), { weight: 0.5, weightUnit: "kg" });
  assert.deepEqual(parseWeightField(10, "lb"), { weight: 10, weightUnit: "lb" });
  assert.deepEqual(parseWeightField(3), { weight: 3, weightUnit: undefined });

  assert.equal(convertWeight(6, "lb", "kg"), 2.72);
  assert.equal(convertWeight(10, "lb", "kg"), 4.54);
  assert.equal(convertWeight(2.72, "kg", "lb"), 6);
  assert.equal(resolveItemWeightInUnit(6, "lb", "kg"), 2.72);
  assert.equal(resolveItemWeightInUnit(3, undefined, "kg"), 3);

  // Vault item note written in lb parses cleanly without extra frontmatter keys
  const lbVaultItem = parseEntityFromNote({
    path: "Suplementos/Itens/Armadura de Placas.md",
    fileName: "Armadura de Placas",
    folder: "Suplementos/Itens",
    mtime: 100,
    frontmatter: {
      type: "item",
      title: "Armadura de Placas",
      rarity: "rare",
      category: "armor",
      weight: 65,
      weight_unit: "lb",
      holder: "[[Cassandra]]",
    },
    body: "# Armadura de Placas\n\nArmadura pesada.",
  });
  assert.ok(lbVaultItem && lbVaultItem.type === "item");
  assert.equal(lbVaultItem.weight, 65);
  assert.equal(lbVaultItem.weightUnit, "lb");
  assert.deepEqual(lbVaultItem.extraFrontmatterKeys, []);

  // Inline "3 lb" string also parses cleanly
  const inlineLbItem = parseEntityFromNote({
    path: "Suplementos/Itens/Adaga Lunar.md",
    fileName: "Adaga Lunar",
    folder: "Suplementos/Itens",
    mtime: 100,
    frontmatter: {
      type: "item",
      title: "Adaga Lunar",
      weight: "3 lb",
    },
    body: "",
  });
  assert.ok(inlineLbItem && inlineLbItem.type === "item");
  assert.equal(inlineLbItem.weight, 3);
  assert.equal(inlineLbItem.weightUnit, "lb");

  // Auto-linked lb item resolves automatically in kg inside a kg backpack
  const kgState = normalizeBackpackState({
    weight_unit: "kg",
    carry_capacity: 60,
    containers: [
      { id: "backpack", name: "Mochila", kind: "backpack", countsTowardCarry: true },
    ],
    items: [
      {
        id: "adaga-ref",
        ref: inlineLbItem.path,
        name: "Adaga Lunar",
        category: "weapon",
        rarity: "common",
        quantity: 1,
        weight: 0,
        equipped: false,
        containerId: "backpack",
      },
    ],
  });

  const resolved = resolveBackpackItems(
    kgState,
    { title: "Cassandra", campaignSlug: "curse-of-strahd-era-de-ouro" },
    [lbVaultItem, inlineLbItem]
  );
  const plate = resolved.find((i) => i.name === "Armadura de Placas");
  const dagger = resolved.find((i) => i.name === "Adaga Lunar");
  assert.equal(plate?.weight, 29.48); // 65 lb -> 29.48 kg
  assert.equal(dagger?.weight, 1.36); // 3 lb -> 1.36 kg

  // Switching an entire backpack from lb to kg converts capacity, containers, and items
  const lbBackpack = normalizeBackpackState({
    weight_unit: "lb",
    carry_capacity: 120,
    containers: [
      { id: "backpack", name: "Mochila", kind: "backpack", countsTowardCarry: true },
      { id: "mount-agro", name: "Alforje", kind: "mount", capacity: 240, countsTowardCarry: false },
    ],
    items: [
      { id: "shield", name: "Escudo", category: "shield", rarity: "common", quantity: 1, weight: 6, equipped: true, containerId: "backpack" },
    ],
  });
  const converted = convertBackpackWeightUnit(lbBackpack, "kg");
  assert.equal(converted.weightUnit, "kg");
  assert.equal(converted.carryCapacity, 54.4);
  assert.equal(converted.containers[1].capacity, 108.9);
  assert.equal(converted.items[0].weight, 2.72);
});
