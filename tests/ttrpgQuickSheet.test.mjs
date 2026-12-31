import test from "node:test";
import assert from "node:assert/strict";
import {
  extractQuickCombatSections,
  extractSheetKpisFromFrontmatter,
} from "../src/data/ttrpgQuickSheet.ts";
import { buildTtrpgSheetTemplate } from "../src/data/ttrpgSheetTemplate.ts";

const CASSANDRA_SAMPLE = `---
type: sheet
sheet_for: "[[Cassandra]]"
class: Paladin
subclass: Oath of Redemption
race: Reborn
alignment: Lawful Good
level: 7
hp: 71
ac: 18
initiative: "+4"
spell_dc: 14
spell_attack: "+6"
spells_prepared: 5
---

# Cassandra

\`\`\`badges
items:
  - label: CA
    value: '{{ frontmatter.ac }}'
\`\`\`

## 🕯️ Vida & Descansos

\`\`\`healthpoints
state_key: cassandra_health
health: '{{ frontmatter.hp }}'
death_saves: always
hitdice:
  dice: d10
  value: '{{ frontmatter.level }}'
reset_on: ["short-rest", "long-rest"]
\`\`\`

\`\`\`event-btns
items:
  - name: Short Rest
    value: short-rest
  - name: Long Rest
    value: long-rest
\`\`\`

## ⚡ Atributos

\`\`\`ability
abilities:
  strength: 8
  dexterity: 18
\`\`\`

### 🎯 Perícias

\`\`\`skills
proficiencies:
  - Acrobatics
\`\`\`

## 📦 Cargas & Reservas

\`\`\`consumable
items:
  - label: "✨ Lay on Hands (x5 PV)"
    state_key: cassandra_lay_on_hands
    uses: 7
    reset_on: long-rest
  - label: "🌌 Channel Divinity"
    state_key: cassandra_channel_divinity
    uses: 1
    reset_on:
      - event: short-rest
        amount: 1
      - event: long-rest
\`\`\`

## ✨ Magias & Espaços

\`\`\`consumable
items:
  - label: "🔹 1º Nível"
    state_key: cassandra_slot_1
    uses: 4
    reset_on: long-rest
  - label: "🔹 2º Nível"
    state_key: cassandra_slot_2
    uses: 3
    reset_on: long-rest
\`\`\`
`;

test("extractQuickCombatSections separates health, spell slots, and charges while excluding abilities/skills", () => {
  const res = extractQuickCombatSections(CASSANDRA_SAMPLE);

  assert.equal(res.hasAnyTtrpgBlocks, true);
  assert.equal(res.healthBlocks.length, 2);
  assert.match(res.healthMarkdown, /```healthpoints/);
  assert.match(res.healthMarkdown, /cassandra_health/);
  assert.match(res.healthMarkdown, /```event-btns/);

  assert.equal(res.spellSlotBlocks.length, 1);
  assert.match(res.spellSlotsMarkdown, /cassandra_slot_1/);
  assert.match(res.spellSlotsMarkdown, /cassandra_slot_2/);
  assert.doesNotMatch(res.spellSlotsMarkdown, /cassandra_lay_on_hands/);

  assert.equal(res.chargeBlocks.length, 1);
  assert.match(res.chargesMarkdown, /cassandra_lay_on_hands/);
  assert.match(res.chargesMarkdown, /cassandra_channel_divinity/);
  assert.match(res.chargesMarkdown, /amount: 1/);
  assert.doesNotMatch(res.chargesMarkdown, /cassandra_slot_1/);

  // Must never include attributes, skills, or badges
  const allCombined = [
    res.healthMarkdown,
    res.spellSlotsMarkdown,
    res.chargesMarkdown,
  ].join("\n");
  assert.doesNotMatch(allCombined, /```ability/);
  assert.doesNotMatch(allCombined, /```skills/);
  assert.doesNotMatch(allCombined, /```badges/);
});

test("extractQuickCombatSections splits mixed consumable blocks from default template cleanly", () => {
  const template = buildTtrpgSheetTemplate({
    name: "Theron",
    className: "Paladino",
    level: 3,
    hp: 28,
    ac: 16,
    lang: "pt-BR",
  });

  const res = extractQuickCombatSections(template);
  assert.equal(res.hasAnyTtrpgBlocks, true);
  assert.equal(res.healthBlocks.length, 2);
  assert.equal(res.spellSlotBlocks.length, 1);
  assert.equal(res.chargeBlocks.length, 1);

  assert.match(res.spellSlotsMarkdown, /theron_slot_1/);
  assert.doesNotMatch(res.spellSlotsMarkdown, /theron_feature_1/);

  assert.match(res.chargesMarkdown, /theron_feature_1/);
  assert.doesNotMatch(res.chargesMarkdown, /theron_slot_1/);
});

test("extractSheetKpisFromFrontmatter parses combat and spellcasting KPIs safely", () => {
  const kpis = extractSheetKpisFromFrontmatter({
    hp: 71,
    ac: 18,
    initiative: "+4",
    spell_dc: 14,
    spell_attack: "+6",
    spells_prepared: 5,
    passive_perception: 9,
    level: 7,
    race: "Reborn",
    class: "Paladin",
    subclass: "Oath of Redemption",
    alignment: "Lawful Good",
  });

  assert.equal(kpis.hp, 71);
  assert.equal(kpis.ac, 18);
  assert.equal(kpis.initiative, "+4");
  assert.equal(kpis.spellDc, 14);
  assert.equal(kpis.spellAttack, "+6");
  assert.equal(kpis.spellsPrepared, 5);
  assert.equal(kpis.passivePerception, 9);
  assert.equal(kpis.level, 7);
  assert.equal(kpis.race, "Reborn");
  assert.equal(kpis.className, "Paladin");
  assert.equal(kpis.subclass, "Oath of Redemption");
  assert.equal(kpis.alignment, "Lawful Good");
});
