import test from "node:test";
import assert from "node:assert/strict";
import { parseEntityFromNote } from "../src/data/schema.ts";
import {
  extractPageImageRefs,
  extractPageMentions,
  filterGmSecrets,
  getSessionLayerMarkdown,
  groupSessionsByAct,
  hasGmSecrets,
  parseSessionLayers,
} from "../src/data/sessionLayers.ts";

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

test("parseSessionLayers extracts PT-BR and EN 3-layer sections cleanly", () => {
  const ptBody = [
    "# Sessão 01 — O Sino de Cinzas",
    "",
    "## Anotações de Sessão",
    "- Chegamos à [[Taverna da Brasa Antiga]].",
    "",
    "## Resumo da Sessão",
    "O grupo encontrou [[Mestra Isolde]].",
    "",
    "## Sessão Completa",
    "Quando o crepúsculo tingiu [[Valoria]], o sino dobrou.",
  ].join("\n");

  const parsed = parseSessionLayers(ptBody);
  assert.equal(parsed.hasLayers, true);
  assert.deepEqual(parsed.availableLayers, ["full", "summary", "notes", "all"]);
  assert.match(parsed.notes ?? "", /Taverna da Brasa Antiga/);
  assert.doesNotMatch(parsed.notes ?? "", /Mestra Isolde/);
  assert.match(parsed.summary ?? "", /Mestra Isolde/);
  assert.match(parsed.full ?? "", /Quando o crepúsculo/);
  assert.equal(getSessionLayerMarkdown(parsed, "summary"), parsed.summary);

  const enBody = [
    "## Session Notes",
    "- Met the captain.",
    "## Session Summary",
    "Short recap.",
    "## Full Session",
    "Full narrative prose.",
  ].join("\n");
  const parsedEn = parseSessionLayers(enBody);
  assert.equal(parsedEn.hasLayers, true);
  assert.match(parsedEn.notes ?? "", /Met the captain/);
  assert.match(parsedEn.summary ?? "", /Short recap/);
  assert.match(parsedEn.full ?? "", /Full narrative prose/);

  const flatBody = "# Capítulo 01\n\nTexto corrido sem camadas.";
  const parsedFlat = parseSessionLayers(flatBody);
  assert.equal(parsedFlat.hasLayers, false);
  assert.deepEqual(parsedFlat.availableLayers, []);
  assert.equal(getSessionLayerMarkdown(parsedFlat, "summary"), parsedFlat.all);
});

test("filterGmSecrets removes [!gm-secret] blocks when hidden and preserves [!read-aloud]", () => {
  const body = [
    "# Capítulo 01",
    "",
    "> [!read-aloud] Chegada",
    "> O vento salgado corta o convés.",
    "",
    "Texto normal para os jogadores.",
    "",
    "> [!gm-secret] Verdade Oculta",
    "> O doutor já abriu a comporta.",
    "> Ele serve à Vigília Abissal.",
    "",
    "## Próxima Cena",
    "Os jogadores entram no pátio.",
  ].join("\n");

  assert.equal(hasGmSecrets(body), true);
  assert.equal(filterGmSecrets(body, false), body);

  const filtered = filterGmSecrets(body, true);
  assert.match(filtered, /\[!read-aloud\]/);
  assert.match(filtered, /O vento salgado corta o convés/);
  assert.match(filtered, /Texto normal para os jogadores/);
  assert.match(filtered, /Os jogadores entram no pátio/);
  assert.doesNotMatch(filtered, /gm-secret/i);
  assert.doesNotMatch(filtered, /doutor já abriu/);
  assert.doesNotMatch(filtered, /Vigília Abissal/);
});

test("extractPageMentions resolves deduplicated wikilinks by type and ignores image embeds", () => {
  const isolde = makeNote(
    "Campanhas/Valoria/NPCs/Mestra Isolde.md",
    "Mestra Isolde",
    "Campanhas/Valoria/NPCs",
    { type: "npc", campaign: "Valoria", status: "alive" }
  );
  const seraphina = makeNote(
    "Campanhas/Valoria/PCs/Seraphina.md",
    "Seraphina",
    "Campanhas/Valoria/PCs",
    { type: "pc", campaign: "Valoria", is_mine: true }
  );
  const valoria = makeNote(
    "Campanhas/Valoria/Locais/Valoria.md",
    "Valoria",
    "Campanhas/Valoria/Locais",
    { type: "location", campaign: "Valoria", location_type: "city" }
  );
  const lanterna = makeNote(
    "Campanhas/Valoria/Itens/Lanterna de Solis.md",
    "Lanterna de Solis",
    "Campanhas/Valoria/Itens",
    { type: "item", campaign: "Valoria" }
  );

  const md = [
    "![[assets/mapa-valoria.png]]",
    "Em [[Valoria|a cidadela]], [[Mestra Isolde]] falou com [[Seraphina]].",
    "Mais tarde, [[Mestra Isolde]] entregou a [[Lanterna de Solis#Historia]].",
    "Referência inexistente: [[Nota Desconhecida]].",
  ].join("\n");

  const mentions = extractPageMentions(md, [isolde, seraphina, valoria, lanterna]);
  assert.equal(mentions.totalCount, 4);
  assert.deepEqual(
    mentions.groups.map((g) => g.type),
    ["npc", "pc", "location", "item"]
  );
  assert.equal(mentions.byType.npc?.length, 1);
  assert.equal(mentions.byType.npc?.[0].title, "Mestra Isolde");

  const imgs = extractPageImageRefs(md, "assets/cover.svg");
  assert.deepEqual(imgs, ["assets/cover.svg", "assets/mapa-valoria.png"]);
});

test("groupSessionsByAct groups GM sessions by act and keeps flat chronological list without acts", () => {
  const s2 = makeNote(
    "Campanhas/B/Sessoes/C2.md",
    "C2",
    "Campanhas/B/Sessoes",
    { type: "session", campaign: "B", number: 2, act: "Ato I", title: "Ecos" }
  );
  const s3 = makeNote(
    "Campanhas/B/Sessoes/C3.md",
    "C3",
    "Campanhas/B/Sessoes",
    { type: "session", campaign: "B", number: 3, act: "Ato II", title: "Pacto" }
  );
  const s1 = makeNote(
    "Campanhas/B/Sessoes/C1.md",
    "C1",
    "Campanhas/B/Sessoes",
    { type: "session", campaign: "B", number: 1, act: "Ato I", title: "Farol" }
  );

  const grouped = groupSessionsByAct([s2, s3, s1]);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].act, "Ato I");
  assert.deepEqual(
    grouped[0].sessions.map((s) => s.number),
    [1, 2]
  );
  assert.equal(grouped[1].act, "Ato II");
  assert.deepEqual(
    grouped[1].sessions.map((s) => s.number),
    [3]
  );

  const p2 = makeNote(
    "Campanhas/A/Sessoes/S2.md",
    "S2",
    "Campanhas/A/Sessoes",
    { type: "session", campaign: "A", number: 2, title: "Segunda" }
  );
  const p1 = makeNote(
    "Campanhas/A/Sessoes/S1.md",
    "S1",
    "Campanhas/A/Sessoes",
    { type: "session", campaign: "A", number: 1, title: "Primeira" }
  );

  const flat = groupSessionsByAct([p2, p1]);
  assert.equal(flat.length, 1);
  assert.equal(flat[0].act, null);
  assert.deepEqual(
    flat[0].sessions.map((s) => s.number),
    [1, 2]
  );
});
