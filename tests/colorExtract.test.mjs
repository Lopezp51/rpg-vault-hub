import test from "node:test";
import assert from "node:assert/strict";
import {
  extractDominantHexColors,
  rgbToHex,
} from "../src/data/colorExtract.ts";

test("rgbToHex formats clamped lowercase hex colors", () => {
  assert.equal(rgbToHex(107, 58, 30), "#6b3a1e");
  assert.equal(rgbToHex(-10, 300, 0), "#00ff00");
});

test("extractDominantHexColors returns distinct dominant tones from RGBA pixels", () => {
  const pixels = [];
  // 40 pixels of rich crimson leather (#7a2420)
  for (let i = 0; i < 40; i++) pixels.push(122, 36, 32, 255);
  // 30 pixels of midnight blue (#1d2d4a)
  for (let i = 0; i < 30; i++) pixels.push(29, 45, 74, 255);
  // 20 pixels of warm parchment (#d4c39e)
  for (let i = 0; i < 20; i++) pixels.push(212, 195, 158, 255);
  // 10 transparent pixels (ignored)
  for (let i = 0; i < 10; i++) pixels.push(0, 255, 0, 0);

  const colors = extractDominantHexColors(pixels, 5);
  assert.equal(colors.length, 3);
  assert.equal(colors[0], "#7a2420");
  assert.equal(colors[1], "#1d2d4a");
  assert.equal(colors[2], "#d4c39e");
});
