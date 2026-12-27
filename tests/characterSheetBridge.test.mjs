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
