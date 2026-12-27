import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCanonicalFrontmatter,
  extractBodyExcerpt,
  extractImagesFromBody,
  extractWikilinksFromText,
  formatSessionFileName,
  parseEntityFromNote,
  parseNpcStatus,
  serializeFrontmatter,
  stripWikilink,
} from "../src/data/schema.ts";
import { DEFAULT_SETTINGS, normalizeSettings } from "../src/data/settings.ts";

test("parseNpcStatus maps emojis and bilingual PT-BR/EN strings cleanly", () => {
  assert.equal(parseNpcStatus("💓 Vivo"), "alive");
  assert.equal(parseNpcStatus("☠️"), "dead");
  assert.equal(parseNpcStatus("📿 Divindade"), "deity");
  assert.equal(parseNpcStatus("❓"), "unknown");
  assert.equal(parseNpcStatus("👻 Desaparecida"), "missing");
  assert.equal(parseNpcStatus("morta"), "dead");
  assert.equal(parseNpcStatus("alive"), "alive");
});

test("stripWikilink and extractWikilinksFromText clean aliases and headings", () => {
  assert.equal(stripWikilink("[[Valoria|Cidade de Valoria]]"), "Valoria");
  assert.equal(stripWikilink("[[Sessão 01#Resumo|Resumo]]"), "Sessão 01");

  const links = extractWikilinksFromText(
    "Encontramos [[Mestra Isolde|Isolde]] em [[Valoria]] com ![[mapa.png]] e [[Lanterna de Solis#Poder]]."
  );
  assert.deepEqual(links, ["Mestra Isolde", "Valoria", "Lanterna de Solis"]);
});

test("extractImagesFromBody detects media-slider, obsidian embeds, and markdown images", () => {
  const body = `
\`\`\`media-slider
![[portrait-a.png]]
![[portrait-b.webp|300]]
\`\`\`
Texto narrativo com ![Cena](assets/cena.jpg) e ![[extra.svg]].
`;
  const imgs = extractImagesFromBody(body);
  assert.deepEqual(imgs, [
    "portrait-a.png",
    "portrait-b.webp",
    "extra.svg",
    "assets/cena.jpg",
  ]);
});

test("parseEntityFromNote supports legacy PT-BR frontmatter aliases without dropping unknown keys", () => {
  const npc = parseEntityFromNote({
    path: "Campanhas/Era de Ouro/NPCs/Strahd.md",
    fileName: "Strahd",
    folder: "Campanhas/Era de Ouro/NPCs",
    mtime: 1000,
    frontmatter: {
      tipo: "NPC",
      Campanha: "[[Era de Ouro]]",
      Status: "☠️",
      Localização: "[[Castelo Ravenloft|Ravenloft]]",
      Afiliação: ["[[Vampiros de Baróvia]]", "[[Corte Sombria]]"],
      custom_dm_note: "preserve-me",
    },
    body: "---\ntipo: NPC\n---\n\nSenhor sombrio.\n![[strahd-art.png]]",
  });

  assert.ok(npc && npc.type === "npc");
  assert.equal(npc.campaign, "Era de Ouro");
  assert.equal(npc.status, "dead");
  assert.equal(npc.location, "Castelo Ravenloft");
  assert.deepEqual(npc.factions, ["Vampiros de Baróvia", "Corte Sombria"]);
  assert.equal(npc.cover, "strahd-art.png");
  assert.deepEqual(npc.extraFrontmatterKeys, ["custom_dm_note"]);
});

test("parseEntityFromNote handles PT-BR item & session aliases and zero-padding helper", () => {
  assert.equal(formatSessionFileName(1), "Sessão 01");
  assert.equal(formatSessionFileName(9), "Sessão 09");
  assert.equal(formatSessionFileName(12, "Capitulo"), "Capitulo 12");

  const item = parseEntityFromNote({
    path: "Campanhas/Valoria/Itens/Espada Solar.md",
    fileName: "Espada Solar",
    folder: "Campanhas/Valoria/Itens",
    mtime: 2000,
    frontmatter: {
      "Item de": "[[Valoria]]",
      "Está com/em": "[[Seraphina]]",
      Raridade: "Lendário",
    },
    body: "Uma lâmina radiante.",
  });

  assert.ok(item && item.type === "item");
  assert.equal(item.campaign, "Valoria");
  assert.equal(item.holder, "Seraphina");
  assert.equal(item.rarity, "Lendário");
});

test("buildCanonicalFrontmatter & serializeFrontmatter output clean YAML", () => {
  const fm = buildCanonicalFrontmatter({
    type: "npc",
    title: "Mestra Isolde",
    campaign: "Cinzas de Valoria",
    status: "alive",
    location: "Valoria",
    factions: ["Ordem do Sol Velado"],
  });

  assert.equal(fm.type, "npc");
  assert.equal(fm.location, "[[Valoria]]");
  assert.deepEqual(fm.factions, ["[[Ordem do Sol Velado]]"]);

  const yaml = serializeFrontmatter(fm);
  assert.ok(yaml.startsWith("---\n"));
  assert.ok(yaml.includes("type: npc"));
  assert.ok(yaml.includes('location: "[[Valoria]]"'));
});

test("normalizeSettings applies defensive defaults and clamping", () => {
  const s = normalizeSettings({
    cardWidth: 999,
    notebookLmSessionBatchSize: 0,
    language: "invalid",
    campaignsFolder: "/MyCampaigns/",
  });

  assert.equal(s.cardWidth, 320);
  assert.equal(s.notebookLmSessionBatchSize, 1);
  assert.equal(s.language, DEFAULT_SETTINGS.language);
  assert.equal(s.campaignsFolder, "MyCampaigns");
});


test("parseEntityFromNote keeps Quotes and Lembretes inside PC subfolder as non-PC satellite notes", () => {
  const quotes = parseEntityFromNote({
    path: "Campanhas/Valoria/PCs/Seraphina/Quotes.md",
    fileName: "Quotes",
    folder: "Campanhas/Valoria/PCs/Seraphina",
    mtime: 1000,
    frontmatter: undefined,
    body: "# Quotes\n- Frase épica",
  });
  assert.equal(quotes, null);

  const mainPcNoFm = parseEntityFromNote({
    path: "Campanhas/Valoria/PCs/Seraphina/Seraphina.md",
    fileName: "Seraphina",
    folder: "Campanhas/Valoria/PCs/Seraphina",
    mtime: 1000,
    frontmatter: undefined,
    body: "# Seraphina",
  });
  assert.equal(mainPcNoFm?.type, "pc");
});

test("extractBodyExcerpt strips H1 title line so excerpts start at the description", () => {
  const excerpt = extractBodyExcerpt(
    "# O Bastião Submerso\n\nCampanha de investigação nas profundezas de [[Arquipélago Abissal]].\n\n## Ganchos\nAlgo desperta."
  );
  assert.equal(
    excerpt,
    "Campanha de investigação nas profundezas de Arquipélago Abissal. Ganchos Algo desperta."
  );
  assert.ok(!excerpt.startsWith("O Bastião Submerso"));
});
