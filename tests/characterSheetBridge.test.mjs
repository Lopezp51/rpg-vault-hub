import test from "node:test";
import assert from "node:assert/strict";
import {
  parseDnd5eSidecarJson,
  parseDnd5eSidecarText,
} from "../src/data/sheetParser.ts";

test("parseDnd5eSidecarJson parses full automated-dnd-character-sheet v0.40.830 structure", () => {
  const sidecar = {
    identity: {
      name: "Seraphina Solis",
      species: "Aasimar",
      background: "Acólita",
      status: "active",
    },
    rulesContext: {
      edition: "2024",
    },
    build: {
      level: 7,
      classes: [
        { name: "Paladina", subclass: "Juramento da Aurora", level: 5 },
        { name: "Feiticeira", subclass: "Alma Divina", level: 2 },
      ],
    },
    hitPoints: {
      current: 52,
      max: 64,
      temp: 8,
    },
    defences: {
      armorClass: {
        total: 19,
        base: 18,
      },
    },
    abilities: {
      str: { score: 16, modifier: 3 },
      dex: { score: 10 },
      con: { score: 14, modifier: 2 },
      int: { score: 8, modifier: -1 },
      wis: { score: 12, modifier: 1 },
      cha: { score: 18, modifier: 4 },
    },
  };

  const summary = parseDnd5eSidecarJson(sidecar, undefined, "char-seraphina");
  assert.ok(summary);
  assert.equal(summary.characterId, "char-seraphina");
  assert.equal(summary.source, "sidecar");
  assert.equal(summary.name, "Seraphina Solis");
  assert.equal(summary.race, "Aasimar");
  assert.equal(summary.background, "Acólita");
  assert.equal(summary.edition, "2024");
  assert.equal(summary.level, 7);
  assert.equal(
    summary.classSummary,
    "Paladina (Juramento da Aurora) 5 / Feiticeira (Alma Divina) 2"
  );
  assert.equal(summary.hpCurrent, 52);
  assert.equal(summary.hpMax, 64);
  assert.equal(summary.hpTemp, 8);
  assert.equal(summary.ac, 19);
  assert.equal(summary.abilities?.str?.score, 16);
  assert.equal(summary.abilities?.str?.mod, 3);
  assert.equal(summary.abilities?.dex?.score, 10);
  assert.equal(summary.abilities?.dex?.mod, 0);
  assert.equal(summary.abilities?.cha?.mod, 4);
});

test("parseDnd5eSidecarJson supports compact demo JSON and merges with frontmatter fallback", () => {
  const existing = {
    characterId: "demo-seraphina-01",
    name: "Seraphina Solis",
    level: 5,
    edition: "2024",
    source: "frontmatter",
  };
  const compact = {
    id: "demo-seraphina-01",
    race: "Aasimar",
    classSummary: "Paladina 5",
    hp: { current: 44, max: 48, temp: 5 },
    ac: 18,
  };

  const merged = parseDnd5eSidecarJson(compact, existing, "demo-seraphina-01");
  assert.ok(merged);
  assert.equal(merged.name, "Seraphina Solis");
  assert.equal(merged.level, 5);
  assert.equal(merged.edition, "2024");
  assert.equal(merged.hpCurrent, 44);
  assert.equal(merged.hpMax, 48);
  assert.equal(merged.hpTemp, 5);
  assert.equal(merged.ac, 18);
  assert.equal(merged.source, "sidecar");
});

test("parseDnd5eSidecarText returns existing summary safely on malformed JSON", () => {
  const existing = {
    characterId: "broken-01",
    name: "Cassandra",
    level: 8,
    source: "frontmatter",
  };
  const res = parseDnd5eSidecarText("{not valid json", existing, "broken-01");
  assert.deepEqual(res, existing);
  assert.equal(parseDnd5eSidecarText("null", undefined, "x"), undefined);
});

test("parseDnd5eSidecarJson parses real v0.40.830 NJ() schema (classInstances, levelHistory, playState, proficiencies, actions, spellcasting)", () => {
  const v40 = {
    schemaVersion: 2,
    characterId: "uuid-cassandra",
    rulesContext: { defaultEdition: "2024" },
    identity: { name: "Cassandra", status: "Active" },
    build: {
      species: { name: "Tiefling" },
      background: { name: "Eremita" },
      classInstances: [
        { id: "cls-1", name: "Cleric", subclassName: "Twilight Domain" },
      ],
      levelHistory: [
        { id: "l1", level: 1, classInstanceId: "cls-1", hitPoints: { dieSize: 8, dieValue: 8 } },
        { id: "l2", level: 2, classInstanceId: "cls-1", hitPoints: { dieSize: 8, dieValue: 5 } },
        { id: "l3", level: 3, classInstanceId: "cls-1", hitPoints: { dieSize: 8, dieValue: 5 } },
        { id: "l4", level: 4, classInstanceId: "cls-1", hitPoints: { dieSize: 8, dieValue: 5 } },
        { id: "l5", level: 5, classInstanceId: "cls-1", hitPoints: { dieSize: 8, dieValue: 5 } },
      ],
    },
    abilities: {
      strength: { base: 10, modifiers: [], manualOverride: null },
      dexterity: { base: 12, modifiers: [{ value: 2 }], manualOverride: null },
      constitution: { base: 14, modifiers: [], manualOverride: null },
      intelligence: { base: 10, modifiers: [], manualOverride: null },
      wisdom: { base: 16, modifiers: [{ value: 2 }], manualOverride: null },
      charisma: { base: 12, modifiers: [], manualOverride: 13 },
    },
    hitPoints: { adjustments: [{ value: 5 }] },
    proficiencies: [
      { id: "p1", kind: "saving-throw", name: "wisdom", multiplier: 1 },
      { id: "p2", kind: "saving-throw", name: "charisma", multiplier: 1 },
      { id: "p3", kind: "skill", name: "Perception", multiplier: 2 },
      { id: "p4", kind: "skill", name: "Insight", multiplier: 1 },
    ],
    playState: {
      hitPoints: { current: 39, temporary: 6 },
      inspiration: true,
      exhaustion: 1,
      conditions: ["Blessed"],
      deathSaves: { successes: 2, failures: 1 },
      combat: {
        manualArmorClass: 18,
        initiativeBonus: 1,
        speeds: { walk: 30, fly: 0 },
        senses: { darkvision: 300 },
      },
    },
    actions: [
      { name: "Mace", attackBonus: 3, damage: "1d6 bludgeoning", actionType: "Action" },
    ],
    spellcasting: {
      profiles: [{ id: "sp-1", name: "Cleric", ability: "wisdom", mode: "prepared" }],
      slotPools: [
        { id: "s1", level: 1, current: 3, maximum: 4, kind: "standard" },
        { id: "s2", level: 2, current: 2, maximum: 3, kind: "standard" },
      ],
      spells: [
        { name: "Sacred Flame", level: 0, prepared: true },
        { name: "Spirit Guardians", level: 3, prepared: true, concentration: true },
      ],
    },
  };

  const summary = parseDnd5eSidecarJson(v40, undefined, "uuid-cassandra");
  assert.ok(summary);
  assert.equal(summary.name, "Cassandra");
  assert.equal(summary.race, "Tiefling");
  assert.equal(summary.background, "Eremita");
  assert.equal(summary.edition, "2024");
  assert.equal(summary.level, 5);
  assert.equal(summary.proficiencyBonus, 3);
  assert.equal(summary.classSummary, "Cleric (Twilight Domain) 5");
  // Level history: (8+2) + 4*(5+2) + 5 adjustment = 10 + 28 + 5 = 43
  assert.equal(summary.hpMax, 43);
  assert.equal(summary.hpCurrent, 39);
  assert.equal(summary.hpTemp, 6);
  assert.equal(summary.ac, 18);
  assert.equal(summary.speed, 30);
  assert.equal(summary.initiative, 3); // dex 14 (+2) + bonus 1
  assert.equal(summary.inspiration, true);
  assert.equal(summary.exhaustion, 1);
  assert.deepEqual(summary.conditions, ["Blessed"]);
  assert.deepEqual(summary.deathSaves, { successes: 2, failures: 1 });
  assert.equal(summary.abilities?.dex?.score, 14);
  assert.equal(summary.abilities?.wis?.score, 18);
  assert.equal(summary.abilities?.cha?.score, 13);
  assert.equal(summary.savingThrows?.wis?.proficient, true);
  assert.equal(summary.savingThrows?.wis?.mod, 7); // +4 wis + 3 prof
  assert.equal(summary.savingThrows?.str?.proficient, false);
  const perception = summary.skills?.find((s) => s.id === "perception");
  assert.equal(perception?.level, "expertise");
  assert.equal(perception?.mod, 10); // +4 wis + 6 expertise
  const insight = summary.skills?.find((s) => s.id === "insight");
  assert.equal(insight?.level, "proficient");
  assert.equal(insight?.mod, 7);
  assert.equal(summary.attacks?.[0]?.name, "Mace");
  assert.equal(summary.attacks?.[0]?.attackBonus, "+3");
  assert.equal(summary.spellcasting?.spellSaveDc, 15); // 8 + 3 + 4
  assert.equal(summary.spellcasting?.spellAttackBonus, 7);
  assert.equal(summary.spellcasting?.slotPools.length, 2);
  assert.equal(summary.spellcasting?.spells.length, 2);
});
