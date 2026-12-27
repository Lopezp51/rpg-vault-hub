import test from "node:test";
import assert from "node:assert/strict";
import { computeBacklinks } from "../src/data/backlinks.ts";
import {
  cleanMarkdownForRag,
  compileNotebookLmBundle,
  computeBundleDiff,
  computeContentHash,
} from "../src/data/notebooklm.ts";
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

function makeMockIndex() {
  const campaign = makeNote(
    "Campanhas/Valoria/_campanha.md",
    "_campanha",
    "Campanhas/Valoria",
    {
      type: "campaign",
      title: "Cinzas de Valoria",
      system: "D&D 5e",
      role: "player",
      status: "active",
      setting: "Reino de Valoria",
    },
    "Premissa da campanha com emojis ⚔️ e acentuação em português."
  );

  const valoria = makeNote(
    "Campanhas/Valoria/Locais/Valoria.md",
    "Valoria",
    "Campanhas/Valoria/Locais",
    { type: "location", campaign: "Cinzas de Valoria", location_type: "city" },
    "Cidadela principal."
  );
  const taverna = makeNote(
    "Campanhas/Valoria/Locais/Taverna.md",
    "Taverna",
    "Campanhas/Valoria/Locais",
    {
      type: "location",
      campaign: "Cinzas de Valoria",
      location_type: "building",
      parent: "[[Valoria]]",
    },
    "Estalagem acolhedora."
  );
  const ordem = makeNote(
    "Campanhas/Valoria/Lore/Ordem Solar.md",
    "Ordem Solar",
    "Campanhas/Valoria/Lore",
    { type: "lore", campaign: "Cinzas de Valoria", category: "Facção" },
    "Guardiões da luz."
  );
  const isolde = makeNote(
    "Campanhas/Valoria/NPCs/Isolde.md",
    "Isolde",
    "Campanhas/Valoria/NPCs",
    {
      type: "npc",
      campaign: "Cinzas de Valoria",
      status: "alive",
      location: "[[Valoria]]",
      factions: ["[[Ordem Solar]]"],
    },
    "Arquivista aliada."
  );
  const segredoNpc = makeNote(
    "Campanhas/Valoria/NPCs/Espiao Secreto.md",
    "Espiao Secreto",
    "Campanhas/Valoria/NPCs",
    {
      type: "npc",
      campaign: "Cinzas de Valoria",
      status: "unknown",
      location: "[[Valoria]]",
      gm_only: true,
    },
    "Infiltrado secreto do Mestre."
  );
  const seraphina = makeNote(
    "Campanhas/Valoria/PCs/Seraphina.md",
    "Seraphina",
    "Campanhas/Valoria/PCs",
    {
      type: "pc",
      campaign: "Cinzas de Valoria",
      class: "Paladina",
      level: 5,
      factions: ["[[Ordem Solar]]"],
      is_mine: true,
    },
    "Paladina do grupo."
  );
  const lanterna = makeNote(
    "Campanhas/Valoria/Itens/Lanterna.md",
    "Lanterna",
    "Campanhas/Valoria/Itens",
    { type: "item", campaign: "Cinzas de Valoria", holder: "[[Seraphina]]" },
    "Relíquia solar."
  );

  const sessions = [];
  for (let i = 1; i <= 12; i += 1) {
    sessions.push(
      makeNote(
        `Campanhas/Valoria/Sessoes/Sessao ${String(i).padStart(2, "0")}.md`,
        `Sessao ${String(i).padStart(2, "0")}`,
        "Campanhas/Valoria/Sessoes",
        {
          type: "session",
          campaign: "Cinzas de Valoria",
          number: i,
          title: `Capítulo ${i}`,
          locations: ["[[Valoria]]"],
        },
        [
          "## Anotações de Sessão",
          "- Nota rápida",
          "",
          "## Resumo da Sessão",
          `Resumo da sessão ${i} em [[Valoria|Cidadela de Valoria]].`,
          "",
          "> [!gm-secret] Bastidor",
          "> Segredo exclusivo do Mestre.",
          "",
          "## Sessão Completa",
          `Narrativa completa da sessão ${i} com [[Isolde]].`,
        ].join("\n")
      )
    );
  }

  const backlinksByPath = computeBacklinks({
    sessions,
    npcs: [isolde, segredoNpc],
    pcs: [seraphina],
    locations: [valoria, taverna],
    lore: [ordem],
    items: [lanterna],
    monsters: [],
  });

  return {
    campaigns: [campaign],
    sessions,
    npcs: [isolde, segredoNpc],
    pcs: [seraphina],
    locations: [valoria, taverna],
    lore: [ordem],
    items: [lanterna],
    monsters: [],
    byPath: {},
    byName: {},
    backlinksByPath,
    indexedAt: Date.now(),
  };
}

test("cleanMarkdownForRag strips comments, page-breaks, image embeds, resolves wikilinks, and preserves UTF-8", () => {
  const dirty = [
    "%% comentário oculto %%",
    '<div style="page-break-after: always;"></div>',
    "![[assets/retrato.png]]",
    "Conversamos com [[Lorde Kaelen Corvus|Kaelen]] sobre [[Valoria#Muralhas]] ⚔️✨.",
    "",
    "> [!gm-secret] Plano",
    "> Ele planeja trair o grupo.",
    "",
    "Texto final preservado com ação e coração.",
  ].join("\n");

  const playerClean = cleanMarkdownForRag(dirty, { profile: "player" });
  assert.doesNotMatch(playerClean, /comentário oculto/);
  assert.doesNotMatch(playerClean, /page-break/);
  assert.doesNotMatch(playerClean, /retrato\.png/);
  assert.doesNotMatch(playerClean, /trair o grupo/);
  assert.match(playerClean, /Conversamos com Kaelen sobre Valoria ⚔️✨\./);
  assert.match(playerClean, /ação e coração/);

  const gmClean = cleanMarkdownForRag(dirty, { profile: "gm" });
  assert.match(gmClean, /\[SEGREDO DO MESTRE: Plano\]/);
  assert.match(gmClean, /Ele planeja trair o grupo/);
});

test("compileNotebookLmBundle enforces player/gm profiles, batching, and backlinks", () => {
  const index = makeMockIndex();

  const playerBundle = compileNotebookLmBundle(index, "cinzas-de-valoria", {
    profile: "player",
    format: "md",
    sessionBatchSize: 10,
    sessionLayers: "summaryAndFull",
  });

  const fileNames = playerBundle.map((f) => f.fileName);
  assert.deepEqual(fileNames, [
    "00_Visao_Geral_e_Grupo.md",
    "01_NPCs_Compilados.md",
    "02_Locais_Compilados.md",
    "03_Lore_e_Faccoes.md",
    "04_Itens_e_Bestiario.md",
    "Sessoes_01-10.md",
    "Sessoes_11-20.md",
  ]);

  const npcFile = playerBundle.find((f) => f.fileName === "01_NPCs_Compilados.md");
  assert.ok(npcFile);
  assert.match(npcFile.content, /Isolde/);
  assert.doesNotMatch(npcFile.content, /Espiao Secreto/);

  const loreFile = playerBundle.find((f) => f.fileName === "03_Lore_e_Faccoes.md");
  assert.ok(loreFile);
  assert.match(loreFile.content, /Membros: .*Isolde/);
  assert.match(loreFile.content, /Seraphina/);

  const sessFile = playerBundle.find((f) => f.fileName === "Sessoes_01-10.md");
  assert.ok(sessFile);
  assert.doesNotMatch(sessFile.content, /Segredo exclusivo do Mestre/);
  assert.match(sessFile.content, /Cidadela de Valoria/);

  const gmBundle = compileNotebookLmBundle(index, "cinzas-de-valoria", {
    profile: "gm",
    format: "txt",
    sessionBatchSize: 5,
    sessionLayers: "all",
  });
  const gmNpcFile = gmBundle.find((f) => f.fileName === "01_NPCs_Compilados.txt");
  assert.ok(gmNpcFile);
  assert.match(gmNpcFile.content, /Espiao Secreto/);

  const gmSessionFiles = gmBundle.filter((f) => f.fileName.startsWith("Sessoes_"));
  assert.deepEqual(
    gmSessionFiles.map((f) => f.fileName),
    ["Sessoes_01-05.txt", "Sessoes_06-10.txt", "Sessoes_11-15.txt"]
  );
});

test("computeContentHash and computeBundleDiff classify new, unchanged, modified, and removed files", () => {
  assert.equal(
    computeContentHash("Olá mundo ⚔️"),
    computeContentHash("Olá mundo ⚔️")
  );
  assert.notEqual(computeContentHash("A"), computeContentHash("B"));

  const index = makeMockIndex();
  const bundle1 = compileNotebookLmBundle(index, "cinzas-de-valoria", {
    profile: "player",
    format: "md",
    sessionBatchSize: 10,
    sessionLayers: "summaryAndFull",
  });

  // First run: all new
  const firstDiff = computeBundleDiff(bundle1, null);
  assert.equal(firstDiff.newCount, bundle1.length);
  assert.equal(firstDiff.modifiedCount, 0);
  assert.equal(firstDiff.unchangedCount, 0);

  // Build sync state from bundle1 + an obsolete file
  const syncState = {
    campaignSlug: "cinzas-de-valoria",
    profile: "player",
    syncedAt: "2026-02-01T00:00:00.000Z",
    files: {
      "Obsoleto.md": { hash: "deadbeef00000000", wordCount: 10 },
    },
  };
  for (const f of bundle1) {
    syncState.files[f.fileName] = { hash: f.hash, wordCount: f.wordCount };
  }

  // Modify 1 NPC and recompile
  index.npcs[0].rawBody = "Arquivista aliada atualizada após a sessão 12.";
  const bundle2 = compileNotebookLmBundle(index, "cinzas-de-valoria", {
    profile: "player",
    format: "md",
    sessionBatchSize: 10,
    sessionLayers: "summaryAndFull",
  });

  const secondDiff = computeBundleDiff(bundle2, syncState);
  assert.equal(secondDiff.modifiedCount, 1);
  assert.equal(secondDiff.newCount, 0);
  assert.equal(secondDiff.removedCount, 1);
  assert.equal(secondDiff.unchangedCount, bundle2.length - 1);

  const modifiedItem = secondDiff.items.find((i) => i.status === "modified");
  assert.equal(modifiedItem?.fileName, "01_NPCs_Compilados.md");
  const removedItem = secondDiff.items.find((i) => i.status === "removed");
  assert.equal(removedItem?.fileName, "Obsoleto.md");
});
