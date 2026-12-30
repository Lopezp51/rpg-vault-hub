import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTtrpgSheetTemplate,
  detectTtrpgToolkitBlocks,
  formatSheetNoteFrontmatterRef,
  isSheetNoteFileName,
  resolveSheetNoteTargetPath,
  sanitizeStateKeyPrefix,
} from "../src/data/ttrpgSheetTemplate.ts";
import { parseEntityFromNote } from "../src/data/schema.ts";

test("detectTtrpgToolkitBlocks recognizes TTRPG UI Toolkit fenced blocks", () => {
  assert.equal(detectTtrpgToolkitBlocks("```healthpoints\nhealth: 50\n```"), true);
  assert.equal(detectTtrpgToolkitBlocks("```weapons\nitems: []\n```"), true);
  assert.equal(detectTtrpgToolkitBlocks("```ability\nabilities:\n  strength: 10\n```"), true);
  assert.equal(detectTtrpgToolkitBlocks("# Diário\n\nTexto narrativo sem blocos."), false);
});

test("isSheetNoteFileName identifies bilingual sheet filenames without false positives", () => {
  assert.equal(isSheetNoteFileName("Ficha"), true);
  assert.equal(isSheetNoteFileName("Ficha Completa"), true);
  assert.equal(isSheetNoteFileName("Ficha - Cassandra"), true);
  assert.equal(isSheetNoteFileName("Sheet"), true);
  assert.equal(isSheetNoteFileName("Cassandra Sheet"), true);
  assert.equal(isSheetNoteFileName("Cassandra"), false);
  assert.equal(isSheetNoteFileName("Lembretes"), false);
});

test("resolveSheetNoteTargetPath uses dedicated PC folder or prefixed filename in generic PCs folder", () => {
  assert.equal(
    resolveSheetNoteTargetPath(
      { folder: "Campanhas/Curse of Strahd/PCs/Cassandra", title: "Cassandra" },
      "pt-BR"
    ),
    "Campanhas/Curse of Strahd/PCs/Cassandra/Ficha.md"
  );
  assert.equal(
    resolveSheetNoteTargetPath(
      { folder: "Campanhas/Curse of Strahd/PCs", title: "Theron" },
      "pt-BR"
    ),
    "Campanhas/Curse of Strahd/PCs/Ficha - Theron.md"
  );
  assert.equal(
    resolveSheetNoteTargetPath(
      { folder: "Campanhas/Curse of Strahd/PCs/Cassandra", title: "Cassandra" },
      "en"
    ),
    "Campanhas/Curse of Strahd/PCs/Cassandra/Sheet.md"
  );
});

test("formatSheetNoteFrontmatterRef stores short filename when sibling and full path otherwise", () => {
  assert.equal(
    formatSheetNoteFrontmatterRef(
      "Campanhas/CoS/PCs/Cassandra",
      "Campanhas/CoS/PCs/Cassandra/Ficha.md"
    ),
    "Ficha.md"
  );
  assert.equal(
    formatSheetNoteFrontmatterRef(
      "Campanhas/CoS/PCs/Cassandra",
      "Campanhas/CoS/Fichas/Cassandra.md"
    ),
    "Campanhas/CoS/Fichas/Cassandra.md"
  );
});

test("sanitizeStateKeyPrefix removes accents and punctuation safely", () => {
  assert.equal(sanitizeStateKeyPrefix("Élodie d'Avalon"), "elodie_d_avalon");
  assert.equal(sanitizeStateKeyPrefix("   "), "character");
});

test("buildTtrpgSheetTemplate generates valid bilingual Markdown with unique state keys", () => {
  const md = buildTtrpgSheetTemplate({
    name: "Cassandra Ashvire",
    campaign: "Curse of Strahd — Era de Ouro",
    race: "Reborn",
    className: "Paladin",
    subclass: "Oath of Redemption",
    level: 7,
    hp: 71,
    ac: 18,
    hitDie: "d10",
    lang: "pt-BR",
  });

  assert.equal(detectTtrpgToolkitBlocks(md), true);
  assert.ok(md.includes("type: sheet"));
  assert.ok(md.includes('sheet_for: "[[Cassandra Ashvire]]"'));
  assert.ok(md.includes("level: 7"));
  assert.ok(md.includes("hp: 71"));
  assert.ok(md.includes("ac: 18"));
  assert.ok(md.includes("state_key: cassandra_ashvire_health"));
  assert.ok(md.includes("state_key: cassandra_ashvire_weapons"));
  assert.ok(md.includes("```weapons"));
  assert.ok(md.includes("```ability"));
  assert.ok(md.includes("```skills"));
  assert.ok(md.includes("```event-btns"));
});

test("schema ignores dedicated sheet notes as standalone entities and reads sheet_note on PCs", () => {
  const sheetEntity = parseEntityFromNote({
    path: "Campanhas/CoS/PCs/Ficha - Theron.md",
    fileName: "Ficha - Theron",
    folder: "Campanhas/CoS/PCs",
    mtime: 1000,
    frontmatter: {
      type: "sheet",
      sheet_for: "[[Theron]]",
      level: 5,
    },
    body: "```healthpoints\nhealth: 40\n```",
  });
  assert.equal(sheetEntity, null);

  const pcEntity = parseEntityFromNote({
    path: "Campanhas/CoS/PCs/Cassandra/Cassandra.md",
    fileName: "Cassandra",
    folder: "Campanhas/CoS/PCs/Cassandra",
    mtime: 1000,
    frontmatter: {
      type: "pc",
      title: "Cassandra",
      is_mine: true,
      sheet_note: "Ficha.md",
    },
    body: "# Cassandra\n\nDiário.",
  });
  assert.ok(pcEntity);
  assert.equal(pcEntity.type, "pc");
  assert.equal(pcEntity.sheetNoteRef, "Ficha.md");
});
