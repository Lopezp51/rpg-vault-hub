import test from "node:test";
import assert from "node:assert/strict";
import {
  addTracker,
  adjustTracker,
  applyDamage,
  applyHeal,
  applyLongRest,
  applyShortRest,
  applyTempHp,
  normalizeCombatState,
  normalizeTrackers,
  removeTracker,
  setTrackerCurrent,
  toggleDeathSave,
  toggleHitDie,
} from "../src/data/characterTrackers.ts";

test("normalizeCombatState merges raw YAML with sheetSummary fallback", () => {
  const state = normalizeCombatState(
    {
      hp: 44,
      maxHp: 48,
      tempHp: 5,
      initiative: "+2",
      spellDc: 15,
      subclass: "Juramento da Aurora",
      alignment: "Leal e Bom",
      hitDiceTotal: 5,
      hitDiceUsed: 1,
      hitDieType: "d10",
    },
    {
      characterId: "demo-seraphina-01",
      ac: 18,
      race: "Aasimar",
      level: 5,
      source: "sidecar",
    },
    5
  );

  assert.equal(state.hp, 44);
  assert.equal(state.maxHp, 48);
  assert.equal(state.tempHp, 5);
  assert.equal(state.ac, 18);
  assert.equal(state.race, "Aasimar");
  assert.equal(state.initiative, "+2");
  assert.equal(state.spellDc, 15);
  assert.equal(state.hitDiceTotal, 5);
  assert.equal(state.hitDiceUsed, 1);
  assert.equal(state.hitDieType, "d10");
});

test("applyDamage consumes tempHp first before reducing hp and clamps at 0", () => {
  const base = normalizeCombatState({ hp: 44, maxHp: 48, tempHp: 5 });

  // Damage fully absorbed by tempHp
  const after3 = applyDamage(base, 3);
  assert.equal(after3.tempHp, 2);
  assert.equal(after3.hp, 44);

  // Damage overflows tempHp into hp
  const after10 = applyDamage(base, 10);
  assert.equal(after10.tempHp, 0);
  assert.equal(after10.hp, 39);

  // Massive damage clamps at 0
  const lethal = applyDamage(base, 100);
  assert.equal(lethal.tempHp, 0);
  assert.equal(lethal.hp, 0);
});

test("applyHeal clamps to maxHp and clears death saves when reviving from 0", () => {
  const downed = normalizeCombatState({
    hp: 0,
    maxHp: 48,
    deathSuccesses: 2,
    deathFailures: 1,
  });

  const revived = applyHeal(downed, 10);
  assert.equal(revived.hp, 10);
  assert.equal(revived.deathSuccesses, 0);
  assert.equal(revived.deathFailures, 0);

  const overhealed = applyHeal(revived, 999);
  assert.equal(overhealed.hp, 48);
});

test("applyTempHp sets temporary hit points safely", () => {
  const base = normalizeCombatState({ hp: 40, maxHp: 48, tempHp: 0 });
  assert.equal(applyTempHp(base, 8).tempHp, 8);
  assert.equal(applyTempHp(base, -5).tempHp, 0);
});

test("toggleHitDie and toggleDeathSave update indices accurately", () => {
  let state = normalizeCombatState({
    hp: 20,
    maxHp: 40,
    hitDiceTotal: 5,
    hitDiceUsed: 1, // 4 remaining (pips 0..3 filled left-to-right)
  });

  // Clicking pip index 0 (1st box) sets remaining=1 -> hitDiceUsed=4
  state = toggleHitDie(state, 0);
  assert.equal(state.hitDiceUsed, 4);
  // Clicking pip index 0 again (last filled box) toggles it off -> remaining=0 -> hitDiceUsed=5
  state = toggleHitDie(state, 0);
  assert.equal(state.hitDiceUsed, 5);
  // Clicking pip index 2 (3rd box) fills 3 remaining -> hitDiceUsed=2
  state = toggleHitDie(state, 2);
  assert.equal(state.hitDiceUsed, 2);
  // Clicking pip index 2 again toggles off -> remaining=2 -> hitDiceUsed=3
  state = toggleHitDie(state, 2);
  assert.equal(state.hitDiceUsed, 3);

  state = toggleDeathSave(state, "success", 1);
  assert.equal(state.deathSuccesses, 2);
  state = toggleDeathSave(state, "success", 1);
  assert.equal(state.deathSuccesses, 1);

  state = toggleDeathSave(state, "failure", 2);
  assert.equal(state.deathFailures, 3);
  state = toggleDeathSave(state, "failure", 0);
  assert.equal(state.deathFailures, 0);
});

test("applyShortRest and applyLongRest recharge appropriate trackers and vitals", () => {
  const combat = normalizeCombatState({
    hp: 22,
    maxHp: 48,
    tempHp: 4,
    hitDiceTotal: 5,
    hitDiceUsed: 4,
    deathSuccesses: 1,
    deathFailures: 2,
  });

  const trackers = normalizeTrackers([
    { id: "channel", label: "Canalizar Divindade", current: 0, max: 1, resetOn: "short" },
    { id: "lay", label: "Imposição de Mãos", current: 10, max: 25, resetOn: "long" },
    { id: "arrows", label: "Flechas de Prata", current: 3, max: 10, resetOn: "manual" },
  ]);

  const shortRes = applyShortRest(combat, trackers);
  assert.equal(shortRes.combat.hp, 22);
  assert.equal(shortRes.trackers[0].current, 1);
  assert.equal(shortRes.trackers[1].current, 10);
  assert.equal(shortRes.trackers[2].current, 3);

  const longRes = applyLongRest(combat, trackers);
  assert.equal(longRes.combat.hp, 48);
  assert.equal(longRes.combat.tempHp, 0);
  assert.equal(longRes.combat.deathSuccesses, 0);
  assert.equal(longRes.combat.deathFailures, 0);
  // Half of 5 = 2 hit dice recovered -> 4 - 2 = 2 remaining used
  assert.equal(longRes.combat.hitDiceUsed, 2);
  assert.equal(longRes.trackers[0].current, 1);
  assert.equal(longRes.trackers[1].current, 25);
  assert.equal(longRes.trackers[2].current, 3);
});

test("adjustTracker, setTrackerCurrent, addTracker, and removeTracker", () => {
  let list = normalizeTrackers([
    { id: "slots-1", label: "Espaços 1º", current: 3, max: 4, resetOn: "long" },
  ]);

  list = adjustTracker(list, "slots-1", -2);
  assert.equal(list[0].current, 1);
  list = adjustTracker(list, "slots-1", -5);
  assert.equal(list[0].current, 0);
  list = setTrackerCurrent(list, "slots-1", 4);
  assert.equal(list[0].current, 4);

  list = addTracker(list, { label: "Inspiração", max: 1, resetOn: "manual" });
  assert.equal(list.length, 2);
  assert.equal(list[1].current, 1);

  list = removeTracker(list, list[1].id);
  assert.equal(list.length, 1);
});
