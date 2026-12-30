import test from "node:test";
import assert from "node:assert/strict";
import { collectUniqueBacklinkConnections } from "../src/data/backlinks.ts";
import {
  buildCharacterChronicleBook,
  buildCharacterGrimoireBook,
  buildGrimoireBook,
  buildGrimoireSpreads,
  computeCharacterChronicleStats,
  computeChronicleStats,
  COVER_COLOR_PRESETS,
  DEFAULT_GRIMOIRE_CONFIG,
  deriveCharacterGrimoireFallback,
  extractCharacterPrologueFromBody,
  hasInlineSpoilers,
  normalizeGrimoireConfig,
  paginateMarkdownIntoPages,
  resolveAnchoredSpreadIndex,
  resolveCampaignGrimoireConfig,
  resolveCharacterChronicleGrimoireConfig,
  resolveCharacterGrimoireConfig,
  SECTION_TAB_COLORS,
  serializeGrimoireConfig,
  transformInlineSpoilers,
} from "../src/data/grimoire.ts";
import {
  classifyCharacterBookChapter,
  parseEntityFromNote,
  parseEntityType,
  sortCharacterBookChapters,
} from "../src/data/schema.ts";

function makeCampaign(overrides = {}) {
  return {
    id: "Campanhas/Valoria/_campanha.md",
    path: "Campanhas/Valoria/_campanha.md",
    fileName: "_campanha",
    folder: "Campanhas/Valoria",
    type: "campaign",
    title: "Cinzas de Valoria",
    campaign: "Cinzas de Valoria",
    campaignSlug: "cinzas-de-valoria",
    slug: "cinzas-de-valoria",
    system: "D&D 5e",
    role: "player",
    status: "active",
    setting: "Reino de Valoria",
    folderPath: "Campanhas/Valoria",
    gallery: [],
    gmOnly: false,
    tags: [],
    mtime: 1,
    bodyExcerpt: "",
    rawBody: "",
    wikilinks: [],
    extraFrontmatterKeys: [],
    ...overrides,
  };
}

function makeSession(number, title, rawBody, overrides = {}) {
  return {
    id: `Campanhas/Valoria/Sessoes/Sessao ${number}.md`,
    path: `Campanhas/Valoria/Sessoes/Sessao ${number}.md`,
    fileName: `Sessao ${number}`,
    folder: "Campanhas/Valoria/Sessoes",
    type: "session",
    title,
    campaign: "Cinzas de Valoria",
    campaignSlug: "cinzas-de-valoria",
    number,
    locations: [],
    gallery: [],
    gmOnly: false,
    tags: [],
    mtime: 1,
    bodyExcerpt: "",
    rawBody,
    wikilinks: [],
    extraFrontmatterKeys: [],
    ...overrides,
  };
}

function makeNpc(title, rawBody, overrides = {}) {
  return {
    id: `Campanhas/Valoria/NPCs/${title}.md`,
    path: `Campanhas/Valoria/NPCs/${title}.md`,
    fileName: title,
    folder: "Campanhas/Valoria/NPCs",
    type: "npc",
    title,
    campaign: "Cinzas de Valoria",
    campaignSlug: "cinzas-de-valoria",
    status: "alive",
    factions: [],
    gallery: [],
    gmOnly: false,
    tags: [],
    mtime: 1,
    bodyExcerpt: "",
    rawBody,
    wikilinks: [],
    extraFrontmatterKeys: [],
    ...overrides,
  };
}

test("normalizeGrimoireConfig validates fields and falls back to defaults", () => {
  const def = normalizeGrimoireConfig(undefined);
  assert.deepEqual(def, DEFAULT_GRIMOIRE_CONFIG);
  assert.equal(COVER_COLOR_PRESETS.length, 6);

  const custom = normalizeGrimoireConfig({
    coverColor: "#1B2E4B",
    cornerStyle: "silver",
    claspStyle: "brass-lock",
    emblem: "moon",
    paperStyle: "nocturne",
  });
  assert.deepEqual(custom, {
    coverColor: "#1b2e4b",
    cornerStyle: "silver",
    claspStyle: "brass-lock",
    emblem: "moon",
    paperStyle: "nocturne",
  });

  const rpgEmblems = normalizeGrimoireConfig({
    emblem: "kanohi-hau",
  });
  assert.equal(rpgEmblems.emblem, "kanohi-hau");
  assert.equal(normalizeGrimoireConfig({ emblem: "dragon" }).emblem, "dragon");

  const invalid = normalizeGrimoireConfig({
    coverColor: "not-a-hex",
    cornerStyle: "diamond",
    claspStyle: "zipper",
    emblem: "not-a-real-emblem",
    paperStyle: "neon",
  });
  assert.deepEqual(invalid, DEFAULT_GRIMOIRE_CONFIG);
});

test("parseEntityFromNote reads spoiler flag and campaign grimoire config without marking them extra", () => {
  const campaign = parseEntityFromNote({
    path: "Campanhas/Valoria/_campanha.md",
    fileName: "_campanha",
    folder: "Campanhas/Valoria",
    mtime: 10,
    frontmatter: {
      type: "campaign",
      title: "Cinzas de Valoria",
      grimoire: {
        coverColor: "#5c1d24",
        cornerStyle: "bronze",
        claspStyle: "ribbon",
        emblem: "crown",
        paperStyle: "aged",
      },
      custom_preserved_key: "keep-me",
    },
    body: "# Cinzas de Valoria\n\nPremissa.",
  });

  assert.equal(campaign?.type, "campaign");
  assert.equal(campaign?.grimoire?.coverColor, "#5c1d24");
  assert.equal(campaign?.grimoire?.emblem, "crown");
  assert.deepEqual(campaign?.extraFrontmatterKeys, ["custom_preserved_key"]);

  const npc = parseEntityFromNote({
    path: "Campanhas/Valoria/NPCs/Traidor.md",
    fileName: "Traidor",
    folder: "Campanhas/Valoria/NPCs",
    mtime: 10,
    frontmatter: {
      type: "npc",
      title: "O Traidor",
      campaign: "Cinzas de Valoria",
      spoiler: true,
    },
    body: "Segredo: ||ele abriu os portoes||.",
  });

  assert.equal(npc?.type, "npc");
  assert.equal(npc?.spoiler, true);
  assert.equal(hasInlineSpoilers(npc?.rawBody ?? ""), true);
  assert.equal(
    transformInlineSpoilers(npc?.rawBody ?? "", true),
    "Segredo: ele abriu os portoes."
  );
});

test("paginateMarkdownIntoPages keeps callouts intact and avoids mid-sentence breaks", () => {
  const callout = [
    "> [!read-aloud] O Sino de Cinzas",
    "> O badalar ecoou pelas docas enevoadas de Porto Cinza.",
    "> Nenhum marinheiro ousou levantar o olhar.",
  ].join("\n");

  const para1 = "Primeira cena longa. ".repeat(14).trim();
  const para2 = "Segunda cena com detalhes importantes. ".repeat(14).trim();

  const md = `## Cena I\n\n${para1}\n\n${callout}\n\n## Cena II\n\n${para2}`;
  const pages = paginateMarkdownIntoPages(md, 340);

  assert.ok(pages.length >= 2, "Should split long markdown across multiple pages");

  // Callout must remain completely intact in a single page
  const calloutPage = pages.find((p) => p.includes("[!read-aloud]"));
  assert.ok(calloutPage, "Callout should be present");
  assert.ok(
    calloutPage.includes("O badalar ecoou") &&
      calloutPage.includes("Nenhum marinheiro ousou"),
    "Callout lines must never be split across pages"
  );

  // No orphaned heading alone at the end of a page
  for (const page of pages) {
    const lines = page.trim().split("\n");
    const lastLine = lines[lines.length - 1] ?? "";
    assert.ok(
      !/^#{1,6}\s+/.test(lastLine),
      `Heading should not be orphaned at end of page: ${lastLine}`
    );
  }
});

test("buildGrimoireBook numbers TOC accurately, paginates sessions, pairs entities into 2 pages, and handles spoilers", () => {
  const campaign = makeCampaign();
  const longSessionBody = [
    "# O Sino de Cinzas",
    "",
    "Paragrafo inicial da aventura em Valoria. ".repeat(12),
    "",
    "> [!gm-secret] Bastidores",
    "> O sineiro e um espiao da Casa Corvus.",
    "",
    "Paragrafo final da sessao com resolucao dramatica. ".repeat(12),
  ].join("\n");

  const session1 = makeSession(1, "O Sino de Cinzas", longSessionBody);
  const npcPublic = makeNpc("Lorde Kaelen Corvus", "Nobre calculista de Valoria.");
  const npcSpoiler = makeNpc("Assassino Oculto", "Identidade secreta.", {
    spoiler: true,
  });
  const npcGmOnly = makeNpc("Vigilante Submerso", "Somente mestre.", {
    gmOnly: true,
  });

  // Table Mode (gmViewEnabled = false)
  const bookTable = buildGrimoireBook(
    campaign,
    {
      sessions: [session1],
      npcs: [npcPublic, npcSpoiler, npcGmOnly],
      locations: [],
      lore: [],
      items: [],
      pcs: [],
    },
    { gmViewEnabled: false, maxCharsPerPage: 360 }
  );

  // Cover + 2 TOC pages + session pages + 2 NPCs * 2 pages (gmOnly hidden in player table mode)
  assert.equal(bookTable.pages[0].kind, "cover");
  assert.equal(bookTable.pages[1].kind, "toc");
  assert.equal(bookTable.pages[2].kind, "toc");

  const sessionPages = bookTable.pages.filter((p) => p.kind === "session-page");
  assert.ok(sessionPages.length >= 2, "Long session should span multiple pages");
  // GM secret callout stripped from visible markdown but retained for optional reveal
  assert.ok(
    sessionPages.every((p) => !(p.markdown ?? "").includes("[!gm-secret]")),
    "GM secret should be filtered out of visible session markdown in Table Mode"
  );
  assert.ok(
    sessionPages.some((p) => p.hasHiddenGmSecrets === true),
    "Last session page should flag hidden GM secrets"
  );

  // Spoiler NPC is kept (veiled); gmOnly NPC is hidden in player table mode
  const npcProfiles = bookTable.pages.filter((p) => p.kind === "entity-profile");
  assert.equal(npcProfiles.length, 2);
  assert.ok(npcProfiles.some((p) => p.title === "Assassino Oculto" && p.isSpoiler));
  assert.ok(!npcProfiles.some((p) => p.title === "Vigilante Submerso"));

  // Every TOC entry's pageNumber matches the exact pageNumber of the target page
  for (const group of bookTable.tocGroups) {
    for (const entry of group.entries) {
      const target = bookTable.pages.find((p) => p.id === entry.pageId);
      assert.ok(target, `TOC target page must exist for ${entry.title}`);
      assert.equal(target.pageNumber, entry.pageNumber);
    }
  }

  // Sticky tabs automatically hide empty sections (locations, lore, items, party)
  const tabIds = bookTable.tabs.map((t) => t.id);
  assert.deepEqual(tabIds, ["cover", "toc", "sessions", "npcs"]);
});

test("buildGrimoireSpreads pairs entity profile on LEFT and lore on RIGHT in desktop mode, and collapses to 1 page in mobile mode", () => {
  const campaign = makeCampaign();
  const session1 = makeSession(1, "Sessao Curta", "Texto breve da sessao.");
  const npc1 = makeNpc("Lorde Kaelen Corvus", "Biografia do Lorde.");

  const book = buildGrimoireBook(campaign, {
    sessions: [session1],
    npcs: [npc1],
    locations: [],
    lore: [],
    items: [],
    pcs: [],
  });

  // Desktop 2-page spreads
  const desktop = buildGrimoireSpreads(book.pages, false);
  assert.equal(desktop.spreads[0].isCover, true);
  assert.equal(desktop.spreads[1].left?.kind, "toc");
  assert.equal(desktop.spreads[1].right?.kind, "toc");

  // Session had 1 page, so right slot before entity-profile should be blank (null)
  // ensuring entity-profile lands on LEFT and entity-lore lands on RIGHT!
  const entitySpread = desktop.spreads.find(
    (s) => s.left?.kind === "entity-profile"
  );
  assert.ok(entitySpread, "Entity profile must land on the LEFT page");
  assert.equal(
    entitySpread.right?.kind,
    "entity-lore",
    "Entity lore must face the entity profile on the RIGHT page"
  );

  // Mobile / Tablet 1-page spreads
  const mobile = buildGrimoireSpreads(book.pages, true);
  assert.equal(mobile.spreads[0].isCover, true);
  assert.ok(
    mobile.spreads.every((s) => s.right === null),
    "Single-page mode must never populate the right slot"
  );
  assert.ok(
    desktop.tabSpreadIndex.npcs !== undefined &&
      mobile.tabSpreadIndex.npcs !== undefined
  );
});

function relativeLuminance(hex) {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function makeMonster(title, rawBody, overrides = {}) {
  return {
    id: `Suplementos/Bestiario/${title}.md`,
    path: `Suplementos/Bestiario/${title}.md`,
    fileName: title,
    folder: "Suplementos/Bestiario",
    type: "monster",
    title,
    campaign: "Cinzas de Valoria",
    campaignSlug: "cinzas-de-valoria",
    system: "D&D 5e",
    creatureType: "Morto-vivo",
    cr: "5",
    campaigns: ["Cinzas de Valoria"],
    gallery: [],
    gmOnly: false,
    tags: [],
    mtime: 1,
    bodyExcerpt: "",
    rawBody,
    wikilinks: [],
    extraFrontmatterKeys: [],
    ...overrides,
  };
}

test("buildGrimoireBook includes Bestiary section in TOC, pages, and tabs when monsters exist and hides when empty", () => {
  const campaign = makeCampaign();
  const monster = makeMonster("Sentinela de Cinzas", "Guardiao das docas.");

  const withMonsters = buildGrimoireBook(campaign, {
    sessions: [],
    npcs: [],
    locations: [],
    lore: [],
    items: [],
    pcs: [],
    monsters: [monster],
  });

  assert.ok(
    withMonsters.tabs.some((t) => t.id === "bestiary" && t.count === 1),
    "Bestiary sticky tab should appear when campaign has monsters"
  );
  const bestiaryGroup = withMonsters.tocGroups.find(
    (g) => g.section === "bestiary"
  );
  assert.ok(bestiaryGroup && bestiaryGroup.entries.length === 1);
  assert.equal(bestiaryGroup.entries[0].title, "Sentinela de Cinzas");

  const profilePage = withMonsters.pages.find(
    (p) => p.kind === "entity-profile" && p.section === "bestiary"
  );
  const lorePage = withMonsters.pages.find(
    (p) => p.kind === "entity-lore" && p.section === "bestiary"
  );
  assert.ok(profilePage && lorePage, "Monster should get facing profile + lore pages");

  const withoutMonsters = buildGrimoireBook(campaign, {
    sessions: [],
    npcs: [],
    locations: [],
    lore: [],
    items: [],
    pcs: [],
    monsters: [],
  });
  assert.ok(
    !withoutMonsters.tabs.some((t) => t.id === "bestiary"),
    "Bestiary sticky tab must auto-hide when there are 0 monsters"
  );
});

test("SECTION_TAB_COLORS meet WCAG AA (>= 4.5:1) contrast against sticky tab text #fdf6e8", () => {
  const tabText = "#fdf6e8";
  for (const [section, bgHex] of Object.entries(SECTION_TAB_COLORS)) {
    const ratio = contrastRatio(bgHex, tabText);
    assert.ok(
      ratio >= 4.5,
      `Sticky tab "${section}" (${bgHex}) contrast ${ratio.toFixed(2)}:1 is below WCAG AA 4.5:1`
    );
  }
});

test("resolveAnchoredSpreadIndex preserves reading position across Desktop <-> Tablet spread rebuilds", () => {
  const campaign = makeCampaign();
  const session1 = makeSession(
    1,
    "O Sino de Cinzas",
    "Paragrafo narrativo da sessao. ".repeat(35)
  );
  const npc1 = makeNpc("Lorde Kaelen Corvus", "Biografia completa do Lorde.");

  const desktopBook = buildGrimoireBook(
    campaign,
    {
      sessions: [session1],
      npcs: [npc1],
      locations: [],
      lore: [],
      items: [],
      pcs: [],
    },
    { maxCharsPerPage: 1020 }
  );
  const tabletBook = buildGrimoireBook(
    campaign,
    {
      sessions: [session1],
      npcs: [npc1],
      locations: [],
      lore: [],
      items: [],
      pcs: [],
    },
    { maxCharsPerPage: 880 }
  );

  const desktopSpreads = buildGrimoireSpreads(desktopBook.pages, false);
  const tabletSpreads = buildGrimoireSpreads(tabletBook.pages, true);

  // Start on Session 1 first page in Desktop (spread 2)
  const sessionPageId = `session:${session1.path}:0`;
  const desktopIdx = desktopSpreads.pageIdToSpreadIndex[sessionPageId];
  assert.equal(desktopIdx, 2);

  // Resize to Tablet -> must stay on Session 1 page 0, NOT teleport to TOC ii (spread 2)!
  const anchoredTabletIdx = resolveAnchoredSpreadIndex(
    sessionPageId,
    tabletSpreads,
    desktopIdx
  );
  assert.equal(tabletSpreads.spreads[anchoredTabletIdx].left?.id, sessionPageId);

  // Anchor TOC ii in Tablet -> resize back to Desktop -> lands on TOC spread 1
  const anchoredDesktopToc = resolveAnchoredSpreadIndex(
    "grimoire:toc:1",
    desktopSpreads,
    2
  );
  assert.equal(anchoredDesktopToc, 1);

  // Anchor a shifted chunk index (e.g. session:...:99) -> falls back to closest chunk of same session
  const shiftedChunkIdx = resolveAnchoredSpreadIndex(
    `session:${session1.path}:99`,
    tabletSpreads,
    0
  );
  assert.equal(
    tabletSpreads.spreads[shiftedChunkIdx].left?.entityPath,
    session1.path
  );
});

test("notebook mode excludes Sessão Completa while chronicle mode renders ONLY Sessão Completa as literary chapters", () => {
  const campaign = makeCampaign();
  const layeredBody = [
    "## Anotações de Sessão",
    "- Pista rápida no cais: o sino tocou três vezes.",
    "- [[Irmão Aldric]] entregou a chave enferrujada.",
    "",
    "## Resumo da Sessão",
    "O grupo investigou o cais de Porto Cinza e descobriu o envolvimento de [[Lorde Kaelen Corvus]].",
    "",
    "## Sessão Completa",
    "A neblina descia espessa sobre as tábuas úmidas do cais quando o primeiro badalar do sino atravessou a noite de Valoria.",
    "",
    "Nenhum marinheiro ousou erguer os olhos enquanto a lanterna de bronze oscilava na proa da barcaça silenciosa.",
  ].join("\n");

  const session1 = makeSession(1, "O Sino de Cinzas", layeredBody);
  const npc1 = makeNpc("Lorde Kaelen Corvus", "Nobre calculista de Valoria.");

  // 1. Notebook mode (Cadernos)
  const notebook = buildGrimoireBook(
    campaign,
    {
      sessions: [session1],
      npcs: [npc1],
      locations: [],
      lore: [],
      items: [],
      pcs: [],
    },
    { mode: "notebook", gmViewEnabled: true }
  );

  const notebookSessionPages = notebook.pages.filter(
    (p) => p.kind === "session-page"
  );
  assert.ok(notebookSessionPages.length >= 1);
  const combinedNotebookMd = notebookSessionPages
    .map((p) => p.markdown ?? "")
    .join("\n");
  assert.ok(
    combinedNotebookMd.includes("Pista rápida no cais"),
    "Notebook mode must include Anotações de Sessão"
  );
  assert.ok(
    combinedNotebookMd.includes("O grupo investigou o cais"),
    "Notebook mode must include Resumo da Sessão"
  );
  assert.ok(
    !combinedNotebookMd.includes("A neblina descia espessa"),
    "Notebook mode must NOT leak ## Sessão Completa prose"
  );
  assert.equal(
    notebookSessionPages[0].hasFullChronicle,
    true,
    "Notebook session page must flag hasFullChronicle when Sessão Completa exists"
  );

  // 2. Chronicle mode (Crônica Literária)
  const chronicle = buildGrimoireBook(
    campaign,
    {
      sessions: [session1],
      npcs: [npc1],
      locations: [],
      lore: [],
      items: [],
      pcs: [],
    },
    { mode: "chronicle", gmViewEnabled: true }
  );

  assert.equal(chronicle.mode, "chronicle");
  assert.equal(chronicle.totalChapters, 1);
  assert.ok(chronicle.totalWords > 20);
  assert.ok(chronicle.totalReadingMinutes >= 1);

  // Chronicle must contain ONLY cover, toc, and chronicle-chapter pages (zero NPCs/items/lore)
  assert.equal(
    chronicle.pages.some(
      (p) => p.kind === "entity-profile" || p.kind === "entity-lore"
    ),
    false,
    "Chronicle mode must not include entity sheets"
  );

  const chapterPages = chronicle.pages.filter(
    (p) => p.kind === "chronicle-chapter"
  );
  assert.ok(chapterPages.length >= 1);
  assert.equal(chapterPages[0].isChapterOpener, true);
  assert.equal(chapterPages[0].chapterNumber, 1);

  const combinedChronicleMd = chapterPages
    .map((p) => p.markdown ?? "")
    .join("\n");
  assert.ok(
    combinedChronicleMd.includes("A neblina descia espessa"),
    "Chronicle mode must render ## Sessão Completa"
  );
  assert.ok(
    !combinedChronicleMd.includes("Pista rápida no cais"),
    "Chronicle mode must NOT include bullet notes from Anotações de Sessão"
  );

  const stats = computeChronicleStats([session1], true);
  assert.equal(stats.chapterCount, 1);
  assert.equal(stats.totalWords, chronicle.totalWords);
});

test("collectUniqueBacklinkConnections strictly deduplicates chips across buckets and path normalization (P0 regression)", () => {
  const aldric = {
    path: "Campanhas/Valoria/NPCs/Irmao Aldric.md",
    title: "Irmão Aldric",
    type: "npc",
  };
  const aldricDup = {
    path: "campanhas\\valoria\\npcs\\irmao aldric.md",
    title: "Irmão Aldric",
    type: "npc",
  };
  const tarik = {
    path: "Campanhas/Valoria/NPCs/Tarik.md",
    title: "Tarik, o Barqueiro",
    type: "npc",
  };
  const gmSecretNpc = {
    path: "Campanhas/Valoria/NPCs/Espiao.md",
    title: "Espião Secreto",
    type: "npc",
    gmOnly: true,
  };
  const selfRef = {
    path: "Campanhas/Valoria/NPCs/Kaelen.md",
    title: "Lorde Kaelen Corvus",
    type: "npc",
  };

  const summary = {
    residents: [aldric, tarik],
    subLocations: [],
    members: [tarik, aldricDup],
    items: [],
    sessions: [],
    related: [selfRef, aldric, gmSecretNpc, tarik],
  };

  const visibleTable = collectUniqueBacklinkConnections(summary, {
    gmViewEnabled: false,
    excludePath: selfRef.path,
    limit: 8,
  });

  assert.deepEqual(
    visibleTable.map((r) => r.title),
    ["Irmão Aldric", "Tarik, o Barqueiro"]
  );

  const visibleGm = collectUniqueBacklinkConnections(summary, {
    gmViewEnabled: true,
    excludePath: selfRef.path,
    limit: 8,
  });

  assert.deepEqual(
    visibleGm.map((r) => r.title),
    ["Irmão Aldric", "Tarik, o Barqueiro", "Espião Secreto"]
  );
});

test("resolveCampaignGrimoireConfig derives distinct default covers from accent while honoring explicit YAML", () => {
  const warmCampaign = makeCampaign({ accent: "#8b3a2b", role: "player" });
  const tealCampaign = makeCampaign({
    slug: "o-bastiao-submerso",
    accent: "#2a6f6b",
    role: "gm",
  });
  const explicitCampaign = makeCampaign({
    accent: "#2a6f6b",
    grimoire: {
      coverColor: "#1b2e4b",
      cornerStyle: "gold",
      claspStyle: "ribbon",
      emblem: "moon",
      paperStyle: "nocturne",
    },
  });

  const warmCfg = resolveCampaignGrimoireConfig(warmCampaign);
  const tealCfg = resolveCampaignGrimoireConfig(tealCampaign);
  const explicitCfg = resolveCampaignGrimoireConfig(explicitCampaign);

  assert.notEqual(
    warmCfg.coverColor,
    tealCfg.coverColor,
    "Campaigns with warm vs teal accents should get distinct default leather colors"
  );
  assert.equal(tealCfg.coverColor, "#244a38");
  assert.equal(tealCfg.cornerStyle, "silver");
  assert.equal(explicitCfg.coverColor, "#1b2e4b");
  assert.equal(explicitCfg.paperStyle, "nocturne");
});

test("normalizeGrimoireConfig and serializeGrimoireConfig handle custom coverImage and overlay flags cleanly", () => {
  const withCover = normalizeGrimoireConfig({
    coverColor: "#1b2e4b",
    cornerStyle: "silver",
    claspStyle: "brass-lock",
    emblem: "moon",
    paperStyle: "aged",
    coverImage: "![[assets/_capas/personagens/seraphina-capa.png]]",
  });

  assert.equal(
    withCover.coverImage,
    "assets/_capas/personagens/seraphina-capa.png"
  );
  assert.equal(withCover.coverImageShowText, true);
  assert.equal(withCover.coverImageShowSpine, true);
  assert.equal(withCover.coverImageShowFittings, false);

  const customFlags = normalizeGrimoireConfig({
    coverImage: "assets/_capas/campanhas/valoria-capa.png",
    coverImageShowText: false,
    coverImageShowSpine: false,
    coverImageShowFittings: true,
  });
  assert.equal(customFlags.coverImageShowText, false);
  assert.equal(customFlags.coverImageShowSpine, false);
  assert.equal(customFlags.coverImageShowFittings, true);

  const serializedWithCover = serializeGrimoireConfig(customFlags);
  assert.equal(
    serializedWithCover.coverImage,
    "assets/_capas/campanhas/valoria-capa.png"
  );
  assert.equal(serializedWithCover.coverImageShowText, false);
  assert.equal(serializedWithCover.coverImageShowSpine, false);
  assert.equal(serializedWithCover.coverImageShowFittings, true);

  // Without coverImage, serialized YAML omits custom cover keys cleanly
  const serializedLeather = serializeGrimoireConfig(DEFAULT_GRIMOIRE_CONFIG);
  assert.equal("coverImage" in serializedLeather, false);
  assert.equal("coverImageShowText" in serializedLeather, false);
});

test("parseEntityFromNote parses grimoire config on PC notes without adding it to extraFrontmatterKeys", () => {
  const pc = parseEntityFromNote({
    path: "Campanhas/Valoria/PCs/Seraphina/Seraphina Solis.md",
    fileName: "Seraphina Solis",
    folder: "Campanhas/Valoria/PCs/Seraphina",
    mtime: 42,
    frontmatter: {
      type: "pc",
      title: "Seraphina Solis",
      campaign: "Cinzas de Valoria",
      class: "Clériga da Luz",
      level: 5,
      is_mine: true,
      grimoire: {
        coverColor: "#735634",
        cornerStyle: "gold",
        claspStyle: "ribbon",
        emblem: "sun",
        paperStyle: "parchment",
        coverImage: "assets/_capas/personagens/seraphina-capa.png",
        coverImageShowText: false,
      },
      custom_pc_field: "preserved",
    },
    body: "# Seraphina Solis\n\nDevota do amanhecer.",
  });

  assert.equal(pc?.type, "pc");
  assert.equal(
    pc?.grimoire?.coverImage,
    "assets/_capas/personagens/seraphina-capa.png"
  );
  assert.equal(pc?.grimoire?.coverImageShowText, false);
  assert.equal(pc?.grimoire?.coverImageShowSpine, true);
  assert.equal(pc?.grimoire?.coverImageShowFittings, false);
  assert.deepEqual(pc?.extraFrontmatterKeys, ["custom_pc_field"]);
});

test("deriveCharacterGrimoireFallback and resolveCharacterGrimoireConfig produce class-themed defaults and honor YAML", () => {
  const clericFallback = deriveCharacterGrimoireFallback({
    path: "PCs/Seraphina.md",
    title: "Seraphina Solis",
    className: "Clériga da Luz",
    factions: [],
    isMine: true,
  });
  const wizardFallback = deriveCharacterGrimoireFallback({
    path: "PCs/Aelar.md",
    title: "Aelar",
    className: "Wizard",
    factions: [],
    isMine: false,
  });
  const barbarianFallback = deriveCharacterGrimoireFallback({
    path: "PCs/Krag.md",
    title: "Krag",
    className: "Bárbaro",
    factions: [],
    isMine: false,
  });

  assert.equal(clericFallback.emblem, "sun");
  assert.equal(wizardFallback.coverColor, "#1b2e4b");
  assert.equal(wizardFallback.emblem, "book");
  assert.equal(barbarianFallback.coverColor, "#5c1d24");
  assert.equal(barbarianFallback.emblem, "sword");

  const resolvedWithOverride = resolveCharacterGrimoireConfig({
    path: "PCs/Seraphina.md",
    title: "Seraphina Solis",
    className: "Clériga da Luz",
    factions: [],
    isMine: true,
    grimoire: {
      coverColor: "#244a38",
      cornerStyle: "silver",
      claspStyle: "brass-lock",
      emblem: "moon",
      paperStyle: "nocturne",
    },
  });
  assert.equal(resolvedWithOverride.coverColor, "#244a38");
  assert.equal(resolvedWithOverride.emblem, "moon");
  assert.equal(resolvedWithOverride.paperStyle, "nocturne");
});

test("buildCharacterGrimoireBook builds Cover, TOC, Dossier/Backstory, Satellite Notes, and Campaign Sessions", () => {
  const campaign = makeCampaign();
  const pc = {
    id: "Campanhas/Valoria/PCs/Seraphina/Seraphina Solis.md",
    path: "Campanhas/Valoria/PCs/Seraphina/Seraphina Solis.md",
    fileName: "Seraphina Solis",
    folder: "Campanhas/Valoria/PCs/Seraphina",
    type: "pc",
    title: "Seraphina Solis",
    campaign: "Cinzas de Valoria",
    campaignSlug: "cinzas-de-valoria",
    className: "Clériga da Luz",
    level: 5,
    status: "alive",
    factions: ["Ordem do Amanhecer"],
    isMine: true,
    gallery: [],
    gmOnly: false,
    tags: [],
    mtime: 10,
    bodyExcerpt: "",
    rawBody:
      "# Seraphina Solis\n\n## História\n\nCresceu sob o farol de Porto Cinza. ".repeat(
        6
      ),
    wikilinks: [],
    extraFrontmatterKeys: [],
    satelliteNotes: [
      {
        path: "Campanhas/Valoria/PCs/Seraphina/Quotes.md",
        fileName: "Quotes",
        title: "Quotes de Seraphina",
        kind: "quotes",
        mtime: 11,
      },
      {
        path: "Campanhas/Valoria/PCs/Seraphina/Lembretes.md",
        fileName: "Lembretes",
        title: "Lembretes de Mesa",
        kind: "reminders",
        mtime: 12,
      },
      {
        path: "Campanhas/Valoria/PCs/Seraphina/Mapa.excalidraw.md",
        fileName: "Mapa.excalidraw",
        title: "Mapa",
        kind: "excalidraw",
        mtime: 13,
      },
    ],
  };

  const session1 = makeSession(
    1,
    "O Sino de Cinzas",
    [
      "## Anotações de Sessão",
      "- Investigamos o farol antigo.",
      "",
      "## Resumo da Sessão",
      "Seraphina acendeu a chama do farol.",
      "",
      "## Sessão Completa",
      "Narrativa longa reservada para a crônica.",
    ].join("\n")
  );

  const book = buildCharacterGrimoireBook(pc, {
    campaign,
    campaignSessions: [session1],
    satelliteBodies: {
      "Campanhas/Valoria/PCs/Seraphina/Quotes.md":
        "# Quotes de Seraphina\n\n> \"A luz não teme o nevoeiro.\"",
      "Campanhas/Valoria/PCs/Seraphina/Lembretes.md":
        "- Perguntar a Aldric sobre o sino.",
    },
    gmViewEnabled: false,
  });

  assert.equal(book.ownerKind, "character");
  assert.equal(book.character?.title, "Seraphina Solis");
  assert.equal(book.pages[0].kind, "cover");
  assert.equal(book.pages[1].kind, "toc");
  assert.equal(book.pages[2].kind, "toc");

  // Dossier profile on left, lore on right, with exact spread.section matching sticky tabs
  const spreads = buildGrimoireSpreads(book.pages, false);
  const tocIndex = spreads.tabSpreadIndex.toc;
  const dossierIndex = spreads.tabSpreadIndex.dossier;
  assert.equal(tocIndex, 1);
  assert.equal(dossierIndex, 2);
  assert.equal(spreads.spreads[tocIndex].section, "toc");
  assert.equal(spreads.spreads[dossierIndex].section, "dossier");

  const dossierSpread = spreads.spreads[dossierIndex];
  assert.equal(dossierSpread.left?.section, "dossier");
  assert.equal(dossierSpread.left?.kind, "entity-profile");
  assert.equal(dossierSpread.right?.section, "dossier");
  assert.equal(dossierSpread.right?.kind, "entity-lore");

  const dossierTab = book.tabs.find((t) => t.id === "dossier");
  assert.ok(dossierTab, "Dossier sticky tab must exist");
  assert.equal(dossierTab.section, "dossier");
  assert.equal(
    spreads.pageIdToSpreadIndex[dossierTab.firstPageId],
    dossierIndex
  );

  // Single-page mode also keeps TOC and Dossier spread sections accurate
  const mobileSpreads = buildGrimoireSpreads(book.pages, true);
  assert.equal(
    mobileSpreads.spreads[mobileSpreads.tabSpreadIndex.toc].section,
    "toc"
  );
  assert.equal(
    mobileSpreads.spreads[mobileSpreads.tabSpreadIndex.dossier].section,
    "dossier"
  );

  // Satellite notes included, Excalidraw excluded
  const quotePage = book.pages.find((p) => p.section === "quotes");
  const reminderPage = book.pages.find((p) => p.section === "reminders");
  assert.ok(quotePage && quotePage.kind === "satellite-page");
  assert.ok(reminderPage && reminderPage.kind === "satellite-page");
  assert.equal(
    book.pages.some((p) => p.entityPath?.includes("excalidraw")),
    false
  );

  // Campaign session included (brief only, with Chronicle link flag)
  const sessionPage = book.pages.find((p) => p.kind === "session-page");
  assert.ok(sessionPage);
  assert.equal(sessionPage.hasFullChronicle, true);
  assert.equal(
    (sessionPage.markdown ?? "").includes("Narrativa longa reservada"),
    false
  );

  // Sticky tabs present in clean order
  assert.deepEqual(
    book.tabs.map((t) => t.id),
    ["cover", "toc", "dossier", "quotes", "reminders", "sessions"]
  );

  // Every TOC entry matches exact target page number
  for (const group of book.tocGroups) {
    for (const entry of group.entries) {
      const target = book.pages.find((p) => p.id === entry.pageId);
      assert.ok(target);
      assert.equal(target.pageNumber, entry.pageNumber);
    }
  }
});

test("Character Chronicle Books: schema classification, independent chronicle_grimoire cover, and hybrid book generation", () => {
  // 1. Solo chapter files inside PCs/<Char>/Capitulos/ or Contos/ must NOT become campaign sessions
  assert.equal(
    parseEntityType(
      { type: "chapter", title: "O Despertar" },
      "01 - O Despertar",
      "Campanhas/Strahd/PCs/Cassandra/Capitulos"
    ),
    null
  );
  assert.equal(
    parseEntityType(
      { book: true },
      "Carta para Barovia",
      "Campanhas/Strahd/PCs/Cassandra"
    ),
    null
  );
  // Campaign-level chapters folder still parses as campaign session
  assert.equal(
    parseEntityType(
      {},
      "Capitulo 01",
      "Campanhas/Strahd/Capitulos"
    ),
    "session"
  );

  // 2. classifyCharacterBookChapter & sortCharacterBookChapters
  const chTale = classifyCharacterBookChapter({
    path: "Campanhas/Strahd/PCs/Cassandra/Contos/02 - A Flor de Fogo.md",
    fileName: "02 - A Flor de Fogo",
    folder: "Campanhas/Strahd/PCs/Cassandra/Contos",
    pcFolder: "Campanhas/Strahd/PCs/Cassandra",
    frontmatter: { date: "2026-03-14" },
    body: "# A Flor de Fogo\n\nCassandra observou a Crossandra brilhar sob a neblina densa de Barovia.",
    mtime: 20,
  });
  const chPrologue = classifyCharacterBookChapter({
    path: "Campanhas/Strahd/PCs/Cassandra/Prologo.md",
    fileName: "Prologo",
    folder: "Campanhas/Strahd/PCs/Cassandra",
    pcFolder: "Campanhas/Strahd/PCs/Cassandra",
    frontmatter: { title: "Cinzas Antes do Amanhecer", date: "2026-01-05" },
    body: "Ela acordou sem memoria do proprio nome, segurando apenas um escudo rachado e uma petala rubra.",
    mtime: 10,
  });
  assert.ok(chTale && chTale.kind === "tale" && chTale.order === 2);
  assert.equal(chTale.title, "A Flor de Fogo");
  assert.ok(chPrologue && chPrologue.kind === "prologue");
  assert.equal(chPrologue.title, "Cinzas Antes do Amanhecer");

  const sortedChapters = sortCharacterBookChapters([chTale, chPrologue]);
  assert.equal(sortedChapters[0].kind, "prologue");
  assert.equal(sortedChapters[1].kind, "tale");

  // 3. Independent chronicle_grimoire cover inherits emblem (crossandra) without copying diary coverImage
  const parsedPc = parseEntityFromNote({
    path: "Campanhas/Strahd/PCs/Cassandra/Cassandra.md",
    fileName: "Cassandra",
    folder: "Campanhas/Strahd/PCs/Cassandra",
    mtime: 30,
    frontmatter: {
      type: "pc",
      title: "Cassandra",
      campaign: "Curse of Strahd — Era de Ouro",
      class: "Paladin",
      level: 7,
      is_mine: true,
      grimoire: {
        coverColor: "#4d1c12",
        cornerStyle: "silver",
        claspStyle: "none",
        emblem: "crossandra",
        paperStyle: "aged",
        coverImage: "assets/_capas/personagens/cassandra-capa.jpg",
      },
    },
    body: "# Cassandra\n\n## Prólogo\n\nUma paladina renascida caminha pelas brumas carregando a promessa de redencao.",
  });

  assert.ok(parsedPc && parsedPc.type === "pc");
  assert.deepEqual(parsedPc.extraFrontmatterKeys, []);

  const inheritedChronicleCfg = resolveCharacterChronicleGrimoireConfig(parsedPc);
  assert.equal(inheritedChronicleCfg.emblem, "crossandra");
  assert.equal(inheritedChronicleCfg.coverColor, "#4d1c12");
  assert.equal(inheritedChronicleCfg.coverImage, undefined);

  const inlinePrologue = extractCharacterPrologueFromBody(parsedPc.rawBody);
  assert.ok(inlinePrologue && inlinePrologue.title === "Prólogo");

  // Explicit chronicle_grimoire overrides independently from grimoire
  const pcWithOwnBookCover = parseEntityFromNote({
    path: "Campanhas/Strahd/PCs/Cassandra/Cassandra.md",
    fileName: "Cassandra",
    folder: "Campanhas/Strahd/PCs/Cassandra",
    mtime: 31,
    frontmatter: {
      type: "pc",
      title: "Cassandra",
      is_mine: true,
      grimoire: { coverColor: "#4d1c12", emblem: "crossandra" },
      chronicle_grimoire: {
        coverColor: "#5c1d24",
        cornerStyle: "gold",
        claspStyle: "ribbon",
        emblem: "crossandra",
        paperStyle: "nocturne",
      },
    },
    body: "# Cassandra",
  });
  assert.ok(pcWithOwnBookCover && pcWithOwnBookCover.type === "pc");
  assert.equal(
    resolveCharacterChronicleGrimoireConfig(pcWithOwnBookCover).paperStyle,
    "nocturne"
  );
  assert.equal(
    resolveCharacterGrimoireConfig(pcWithOwnBookCover).paperStyle,
    "aged"
  );

  // 4. Hybrid book binds solo chapters + campaign `## Sessão Completa` chapters
  const pcWithChapters = {
    ...parsedPc,
    bookChapters: sortedChapters,
  };
  const campaign = makeCampaign({
    title: "Curse of Strahd — Era de Ouro",
    slug: "curse-of-strahd-era-de-ouro",
  });
  const session = makeSession(
    1,
    "Brumas de Barovia",
    [
      "# Brumas de Barovia",
      "",
      "## Resumo da Sessão",
      "Resumo rapido de mesa.",
      "",
      "## Sessão Completa",
      "As portas de ferro rangeram enquanto Cassandra erguia seu escudo contra o vento gelado de Barovia.",
    ].join("\n"),
    { date: "2026-04-02" }
  );

  const stats = computeCharacterChronicleStats(pcWithChapters, [session], false);
  assert.equal(stats.soloCount, 2);
  assert.equal(stats.campaignChapterCount, 1);
  assert.equal(stats.chapterCount, 3);
  assert.ok(stats.totalWords > 20);

  const book = buildCharacterChronicleBook(pcWithChapters, {
    campaign,
    campaignSessions: [session],
    chapterBodies: {
      [chPrologue.path]:
        "Ela acordou sem memoria do proprio nome, segurando apenas um escudo rachado e uma petala rubra.",
      [chTale.path]:
        "# A Flor de Fogo\n\nCassandra observou a Crossandra brilhar sob a neblina densa de Barovia.",
    },
    gmViewEnabled: false,
  });

  assert.equal(book.mode, "chronicle");
  assert.equal(book.ownerKind, "character");
  assert.equal(book.totalChapters, 3);
  assert.deepEqual(
    book.tocGroups.map((g) => g.section),
    ["tales", "sessions"]
  );
  // Standalone prologue suppresses duplicate inline prologue
  const prologuePages = book.pages.filter((p) => p.chapterKind === "prologue");
  assert.equal(prologuePages.length, 1);
  assert.equal(prologuePages[0].title, "Cinzas Antes do Amanhecer");
  assert.equal(prologuePages[0].chapterDate, "2026-01-05");

  const sessionChapter = book.pages.find((p) => p.chapterKind === "session");
  assert.ok(sessionChapter);
  assert.equal(sessionChapter.title, "Brumas de Barovia");
  assert.equal(sessionChapter.chapterDate, "2026-04-02");
  assert.equal((sessionChapter.markdown ?? "").includes("Resumo rapido"), false);

  // Every TOC entry maps to the exact printed page number
  for (const group of book.tocGroups) {
    for (const entry of group.entries) {
      const target = book.pages.find((p) => p.id === entry.pageId);
      assert.ok(target, `Missing page for TOC entry ${entry.title}`);
      assert.equal(target.pageNumber, entry.pageNumber);
    }
  }
});
