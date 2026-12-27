import test from "node:test";
import assert from "node:assert/strict";
import { buildLocationTree, computeBacklinks } from "../src/data/backlinks.ts";
import { parseEntityFromNote } from "../src/data/schema.ts";

function makeNote(path, fileName, folder, frontmatter, body = "") {
  return parseEntityFromNote({
    path,
    fileName,
    folder,
    mtime: 1000,
    frontmatter,
    body,
  });
}

test("computeBacklinks connects cities, sub-locations, NPCs, factions, items, PCs, and sessions", () => {
  const valoria = makeNote(
    "Campanhas/Valoria/Locais/Valoria.md",
    "Valoria",
    "Campanhas/Valoria/Locais",
    { type: "location", campaign: "Valoria", location_type: "city" }
  );
  const taverna = makeNote(
    "Campanhas/Valoria/Locais/Taverna.md",
    "Taverna",
    "Campanhas/Valoria/Locais",
    {
      type: "location",
      campaign: "Valoria",
      location_type: "building",
      parent: "[[Valoria]]",
    }
  );
  const ordem = makeNote(
    "Campanhas/Valoria/Lore/Ordem Solar.md",
    "Ordem Solar",
    "Campanhas/Valoria/Lore",
    { type: "lore", campaign: "Valoria", category: "Facção" }
  );
  const isolde = makeNote(
    "Campanhas/Valoria/NPCs/Isolde.md",
    "Isolde",
    "Campanhas/Valoria/NPCs",
    {
      type: "npc",
      campaign: "Valoria",
      status: "alive",
      location: "[[Valoria]]",
      factions: ["[[Ordem Solar]]"],
    }
  );
  const seraphina = makeNote(
    "Campanhas/Valoria/PCs/Seraphina.md",
    "Seraphina",
    "Campanhas/Valoria/PCs",
    {
      type: "pc",
      campaign: "Valoria",
      class: "Paladina",
      level: 5,
      factions: ["[[Ordem Solar]]"],
      is_mine: true,
    }
  );
  const lanterna = makeNote(
    "Campanhas/Valoria/Itens/Lanterna.md",
    "Lanterna",
    "Campanhas/Valoria/Itens",
    {
      type: "item",
      campaign: "Valoria",
      holder: "[[Seraphina]]",
    }
  );
  const sessao01 = makeNote(
    "Campanhas/Valoria/Sessoes/Sessão 01.md",
    "Sessão 01",
    "Campanhas/Valoria/Sessoes",
    {
      type: "session",
      campaign: "Valoria",
      number: 1,
      locations: ["[[Valoria]]"],
    },
    "Conversamos com [[Isolde]] sobre a [[Lanterna]] da [[Ordem Solar]]."
  );

  const summaries = computeBacklinks({
    sessions: [sessao01],
    npcs: [isolde],
    pcs: [seraphina],
    locations: [valoria, taverna],
    lore: [ordem],
    items: [lanterna],
    monsters: [],
  });

  // Valoria has sub-location Taverna, resident Isolde, and appears in Sessão 01
  assert.deepEqual(
    summaries[valoria.path].subLocations.map((r) => r.title),
    ["Taverna"]
  );
  assert.deepEqual(
    summaries[valoria.path].residents.map((r) => r.title),
    ["Isolde"]
  );
  assert.deepEqual(
    summaries[valoria.path].sessions.map((r) => r.title),
    ["Sessão 01"]
  );

  // Ordem Solar has members Isolde & Seraphina and appears in Sessão 01
  assert.deepEqual(
    summaries[ordem.path].members.map((r) => r.title).sort(),
    ["Isolde", "Seraphina"]
  );
  assert.deepEqual(
    summaries[ordem.path].sessions.map((r) => r.title),
    ["Sessão 01"]
  );

  // Seraphina owns Lanterna
  assert.deepEqual(
    summaries[seraphina.path].items.map((r) => r.title),
    ["Lanterna"]
  );

  // Location tree nests Taverna under Valoria and counts residents
  const tree = buildLocationTree([valoria, taverna], summaries);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].location.title, "Valoria");
  assert.equal(tree[0].residentCount, 1);
  assert.equal(tree[0].children.length, 1);
  assert.equal(tree[0].children[0].location.title, "Taverna");
});
