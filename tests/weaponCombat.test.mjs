import test from "node:test";
import assert from "node:assert/strict";
import {
  buildD20RollFormula,
  computeAbilityModifier,
  computeProficiencyBonus,
  extractSheetCombatProfile,
  resolveWeaponCombatStats,
} from "../src/data/weaponCombat.ts";

const CASSANDRA_SHEET = `---
level: 7
---

\`\`\`ability
abilities:
  strength: 8
  dexterity: 18
  constitution: 16
  intelligence: 8
  wisdom: 8
  charisma: 16
\`\`\`

\`\`\`weapons
state_key: cassandra_weapons
items:
  - name: Chicote
    type: Martial Melee
    damage: 1d4
    damage_type: Slashing
    properties:
      - Finesse
      - Reach
  - name: Shortsword
    type: Martial Melee
    damage: 1d6
    damage_type: Piercing
    properties:
      - Finesse
      - Light
  - name: Lança
    type: Martial Melee
    damage: 1d12
    damage_type: Piercing
    properties:
      - Reach
      - Special
\`\`\`
`;

test("ability modifier and proficiency bonus follow 5e math", () => {
  assert.equal(computeAbilityModifier(8), -1);
  assert.equal(computeAbilityModifier(10), 0);
  assert.equal(computeAbilityModifier(18), 4);
  assert.equal(computeProficiencyBonus(1), 2);
  assert.equal(computeProficiencyBonus(4), 2);
  assert.equal(computeProficiencyBonus(5), 3);
  assert.equal(computeProficiencyBonus(7), 3);
  assert.equal(computeProficiencyBonus(9), 4);
  assert.equal(buildD20RollFormula(7), "1d20+7");
  assert.equal(buildD20RollFormula(-1), "1d20-1");
  assert.equal(buildD20RollFormula(0), "1d20");
});

test("resolveWeaponCombatStats derives Finesse (DEX) and Strength weapons accurately for Cassandra", () => {
  const profile = extractSheetCombatProfile(CASSANDRA_SHEET, 7);
  assert.equal(profile.proficiencyBonus, 3);
  assert.equal(profile.abilities.dex, 18);
  assert.equal(profile.abilities.str, 8);
  assert.equal(profile.weapons.length, 3);

  const whip = resolveWeaponCombatStats(
    { name: "Chicote", category: "weapon", stat: "1d4" },
    profile
  );
  assert.ok(whip);
  assert.equal(whip.attackBonusText, "+7");
  assert.equal(whip.damageFormula, "1d4+4");
  assert.equal(whip.damageType, "Slashing");
  assert.equal(whip.abilityUsed, "dex");
  assert.equal(whip.rollAttack, "1d20+7");
  assert.equal(whip.rollDamage, "1d4+4");
  assert.equal(whip.rollCrit, "2d4+4");

  const lance = resolveWeaponCombatStats(
    { name: "Lança", category: "weapon", stat: "1d12" },
    profile
  );
  assert.ok(lance);
  assert.equal(lance.attackBonusText, "+2");
  assert.equal(lance.damageFormula, "1d12-1");
  assert.equal(lance.abilityUsed, "str");
  assert.equal(lance.rollAttack, "1d20+2");
  assert.equal(lance.rollDamage, "1d12-1");
  assert.equal(lance.rollCrit, "2d12-1");
});

test("resolveWeaponCombatStats supports magic +N bonuses and explicit attackBonus/damage overrides", () => {
  const profile = extractSheetCombatProfile(CASSANDRA_SHEET, 7);

  const magicWhip = resolveWeaponCombatStats(
    { name: "Chicote +1", category: "weapon", stat: "1d4" },
    profile
  );
  assert.ok(magicWhip);
  assert.equal(magicWhip.attackBonusText, "+8");
  assert.equal(magicWhip.damageFormula, "1d4+5");
  assert.equal(magicWhip.rollAttack, "1d20+8");
  assert.equal(magicWhip.rollDamage, "1d4+5");

  const customOverride = resolveWeaponCombatStats(
    {
      name: "Lâmina Solar",
      category: "weapon",
      stat: "1d8+6",
      attackBonus: "+9",
      damageType: "Radiant",
    },
    profile
  );
  assert.ok(customOverride);
  assert.equal(customOverride.attackBonusText, "+9");
  assert.equal(customOverride.damageFormula, "1d8+6");
  assert.equal(customOverride.damageType, "Radiant");
  assert.equal(customOverride.rollAttack, "1d20+9");
  assert.equal(customOverride.rollDamage, "1d8+6");
  assert.equal(customOverride.rollCrit, "2d8+6");

  // Non-weapons return undefined
  assert.equal(
    resolveWeaponCombatStats(
      { name: "Escudo Rebuke MK II", category: "shield", stat: "+2 CA" },
      profile
    ),
    undefined
  );
});
