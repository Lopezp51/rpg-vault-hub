import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOrganizedImagePath,
  filterCandidateImages,
  getMimeExtension,
  getRecentImages,
  isImageFilePath,
  isLooseImagePath,
  sanitizeImageBaseName,
} from "../src/data/imageOrganizer.ts";

test("isImageFilePath recognizes common raster & svg image formats", () => {
  assert.equal(isImageFilePath("Pasted image 20260101.png"), true);
  assert.equal(isImageFilePath("assets/cover.SVG"), true);
  assert.equal(isImageFilePath("portrait.webp"), true);
  assert.equal(isImageFilePath("notes/Sessao 01.md"), false);
  assert.equal(isImageFilePath("data/sheet.json"), false);
});

test("sanitizeImageBaseName removes invalid characters and trailing extensions", () => {
  assert.equal(
    sanitizeImageBaseName("  Mestra: Isolde / Retrato?.png  "),
    "Mestra- Isolde - Retrato-"
  );
  assert.equal(sanitizeImageBaseName("..."), "imagem");
  assert.equal(sanitizeImageBaseName("Seraphina Solis.webp"), "Seraphina Solis");
});

test("buildOrganizedImagePath produces canonical assets/<campaign>/<category>/<file>", () => {
  const dest = buildOrganizedImagePath({
    campaignFolderName: "Cinzas de Valoria",
    category: "npcs",
    baseName: "Lorde Kaelen",
    extension: "png",
  });
  assert.equal(dest, "assets/Cinzas de Valoria/NPCs/Lorde Kaelen.png");

  const destLore = buildOrganizedImagePath({
    campaignFolderName: "O Bastião Submerso",
    category: "criaturas",
    baseName: "Sereia: Vidro.jpg",
    extension: ".JPG",
  });
  assert.equal(destLore, "assets/O Bastião Submerso/Criaturas/Sereia- Vidro.jpg");
});

test("isLooseImagePath distinguishes images outside assets/ from organized ones", () => {
  assert.equal(isLooseImagePath("Pasted image 123.png"), true);
  assert.equal(isLooseImagePath("Campanhas/Valoria/mapa.webp"), true);
  assert.equal(isLooseImagePath("assets/Valoria/NPCs/isolde.png"), false);
  assert.equal(isLooseImagePath("Assets/_demo/cover.svg"), false);
  assert.equal(isLooseImagePath(".obsidian/plugins/icon.png"), false);
  assert.equal(isLooseImagePath("Campanhas/Valoria/nota.md"), false);
});

test("filterCandidateImages sorts loose images first by mtime DESC", () => {
  const files = [
    { path: "assets/Valoria/NPCs/old.png", mtime: 500 },
    { path: "Pasted image 1.png", mtime: 200 },
    { path: "Pasted image 2.png", mtime: 400 },
    { path: "Campanhas/nota.md", mtime: 999 },
    { path: ".obsidian/icon.png", mtime: 999 },
  ];

  const onlyLoose = filterCandidateImages(files, false);
  assert.deepEqual(
    onlyLoose.map((f) => f.path),
    ["Pasted image 2.png", "Pasted image 1.png"]
  );

  const includeAll = filterCandidateImages(files, true);
  assert.deepEqual(
    includeAll.map((f) => f.path),
    ["Pasted image 2.png", "Pasted image 1.png", "assets/Valoria/NPCs/old.png"]
  );
});

test("getRecentImages returns top N newest images across vault sorted by mtime DESC", () => {
  const files = Array.from({ length: 14 }, (_, idx) => ({
    path: idx % 2 === 0 ? `assets/Demo/NPCs/img-${idx}.png` : `loose-${idx}.webp`,
    mtime: 1000 + idx * 100,
  }));
  files.push({ path: ".obsidian/themes/bg.png", mtime: 99999 });
  files.push({ path: "nota.md", mtime: 99998 });

  const recent = getRecentImages(files, 10);
  assert.equal(recent.length, 10);
  assert.equal(recent[0].path, "loose-13.webp");
  assert.equal(recent[9].path, "assets/Demo/NPCs/img-4.png");
});

test("getMimeExtension maps common image MIME types cleanly", () => {
  assert.equal(getMimeExtension("image/png"), "png");
  assert.equal(getMimeExtension("image/jpeg"), "jpg");
  assert.equal(getMimeExtension("image/webp"), "webp");
  assert.equal(getMimeExtension("image/svg+xml"), "svg");
  assert.equal(getMimeExtension("image/gif"), "gif");
  assert.equal(getMimeExtension(undefined), "png");
});
