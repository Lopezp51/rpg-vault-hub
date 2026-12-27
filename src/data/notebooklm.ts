import { buildLocationTree, getEntityBacklinks } from "./backlinks";
import { normalizeEntityName } from "./schema";
import {
  filterGmSecrets,
  getSessionLayerMarkdown,
  parseSessionLayers,
} from "./sessionLayers";
import type {
  CampaignRecord,
  NotebookLmFormat,
  NotebookLmProfile,
  SessionRecord,
  VaultIndex,
} from "./types";

export type NotebookLmSessionLayersOption =
  | "summaryAndFull"
  | "summaryOnly"
  | "all";

export interface NotebookLmCompileOptions {
  profile: NotebookLmProfile;
  format: NotebookLmFormat;
  sessionBatchSize: number;
  sessionLayers: NotebookLmSessionLayersOption;
}

export interface NotebookLmFile {
  fileName: string;
  content: string;
  hash: string;
  wordCount: number;
  itemCount: number;
}

export interface NotebookLmSyncFileEntry {
  hash: string;
  wordCount: number;
}

export interface NotebookLmSyncState {
  campaignSlug: string;
  profile: NotebookLmProfile;
  syncedAt: string;
  files: Record<string, NotebookLmSyncFileEntry>;
}

export type NotebookLmDiffStatus =
  | "new"
  | "modified"
  | "unchanged"
  | "removed";

export interface NotebookLmDiffItem {
  fileName: string;
  status: NotebookLmDiffStatus;
  wordCount: number;
  itemCount: number;
  hash?: string;
  file?: NotebookLmFile;
}

export interface NotebookLmDiffResult {
  items: NotebookLmDiffItem[];
  newCount: number;
  modifiedCount: number;
  unchangedCount: number;
  removedCount: number;
  totalWords: number;
  updateWords: number;
  hasPendingUpdates: boolean;
}

/**
 * Pure UTF-8 FNV-1a 64-bit deterministic hash (hex string), zero Node dependencies.
 */
export function computeContentHash(content: string): string {
  const normalized = content.replace(/\r\n/g, "\n");
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;

  for (let i = 0; i < normalized.length; i += 1) {
    let code = normalized.charCodeAt(i);
    // Handle UTF-16 surrogate pairs to encode full Unicode code point as UTF-8
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < normalized.length) {
      const next = normalized.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i += 1;
      }
    }

    const bytes: number[] = [];
    if (code <= 0x7f) {
      bytes.push(code);
    } else if (code <= 0x7ff) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code <= 0xffff) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }

    for (const byte of bytes) {
      hash ^= BigInt(byte);
      hash = (hash * prime) & mask;
    }
  }

  return hash.toString(16).padStart(16, "0");
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Cleans Obsidian Markdown into crisp, UTF-8 RAG-friendly prose for NotebookLM.
 */
export function cleanMarkdownForRag(
  text: string,
  options: { profile: NotebookLmProfile }
): string {
  let out = text.replace(/\r\n/g, "\n");

  // Strip GM secrets in player profile
  if (options.profile === "player") {
    out = filterGmSecrets(out, true);
  }

  // Strip Obsidian comments %%...%%
  out = out.replace(/%%[\s\S]*?%%/g, "");

  // Remove legacy HTML page-break divs
  out = out.replace(
    /<div\s+style=["'][^"']*page-break[^"']*["'][^>]*>\s*<\/div>/gi,
    ""
  );
  out = out.replace(
    /<div\s+style=["'][^"']*page-break[^"']*["'][^>]*\/?>/gi,
    ""
  );

  // Strip media-slider fenced code blocks if present
  out = out.replace(/```media-slider[\s\S]*?```/gi, "");

  // Remove Obsidian embeds ![[...]]
  out = out.replace(/!\[\[[^\]]+\]\]/g, "");

  // Remove Markdown image syntax ![alt](path)
  out = out.replace(/!\[[^\]]*\]\([^)]+\)/g, "");

  // Resolve wikilinks [[Target|Alias]] -> Alias, [[Target#Heading]] -> Target, [[Target]] -> Target
  out = out.replace(/\[\[([^\]]+)\]\]/g, (_full, inner: string) => {
    const pipeIdx = inner.indexOf("|");
    if (pipeIdx >= 0) {
      const alias = inner.slice(pipeIdx + 1).trim();
      if (alias) return alias;
    }
    const target = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).trim();
    const hashIdx = target.indexOf("#");
    return (hashIdx >= 0 ? target.slice(0, hashIdx) : target).trim();
  });

  // In GM mode, make [!gm-secret] and [!read-aloud] callout markers human-readable for RAG
  out = out.replace(
    /^\s*>\s*\[!gm-secret\]\s*(.*)$/gim,
    (_m, title: string) =>
      `> [SEGREDO DO MESTRE${title.trim() ? `: ${title.trim()}` : ""}]`
  );
  out = out.replace(
    /^\s*>\s*\[!read-aloud\]\s*(.*)$/gim,
    (_m, title: string) =>
      `> [LER EM VOZ ALTA${title.trim() ? `: ${title.trim()}` : ""}]`
  );

  // Clean trailing spaces and collapse excess blank lines
  out = out
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return out;
}

function makeFile(
  fileName: string,
  content: string,
  itemCount: number
): NotebookLmFile {
  const normalized = content.replace(/\r\n/g, "\n").trim() + "\n";
  return {
    fileName,
    content: normalized,
    hash: computeContentHash(normalized),
    wordCount: countWords(normalized),
    itemCount,
  };
}

function formatSessionBodyForRag(
  session: SessionRecord,
  options: NotebookLmCompileOptions
): string {
  const parsed = parseSessionLayers(session.rawBody);
  let chosen = session.rawBody;

  if (parsed.hasLayers) {
    if (options.sessionLayers === "summaryOnly") {
      chosen = parsed.summary ?? getSessionLayerMarkdown(parsed, "all");
    } else if (options.sessionLayers === "summaryAndFull") {
      const parts = [parsed.summary, parsed.full].filter(
        (x): x is string => Boolean(x)
      );
      chosen = parts.length > 0 ? parts.join("\n\n") : parsed.all;
    } else {
      chosen = parsed.all;
    }
  }

  return cleanMarkdownForRag(chosen, { profile: options.profile });
}

function formatCampaignHeader(
  campaign: CampaignRecord,
  sectionTitle: string,
  profile: NotebookLmProfile
): string {
  const profileLabel =
    profile === "player" ? "Jogador (Sem Spoilers)" : "Mestre (Completo)";
  return [
    `# ${campaign.title} — ${sectionTitle}`,
    "",
    `- Sistema: ${campaign.system}`,
    `- Perfil: ${profileLabel}`,
    campaign.setting ? `- Cenário: ${campaign.setting}` : null,
    "",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

/**
 * Compiles a campaign into stable, clean UTF-8 RAG source packages for NotebookLM.
 */
export function compileNotebookLmBundle(
  index: VaultIndex,
  campaignSlug: string,
  options: NotebookLmCompileOptions
): NotebookLmFile[] {
  const campaign = index.campaigns.find((c) => c.slug === campaignSlug);
  if (!campaign) return [];

  const ext = options.format === "txt" ? "txt" : "md";
  const allowGmOnly = options.profile === "gm";
  const batchSize = Math.max(1, Math.floor(options.sessionBatchSize || 10));

  const pcs = index.pcs.filter((p) => p.campaignSlug === campaignSlug);
  const npcs = index.npcs
    .filter((n) => n.campaignSlug === campaignSlug)
    .filter((n) => allowGmOnly || !n.gmOnly);
  const locations = index.locations
    .filter((l) => l.campaignSlug === campaignSlug)
    .filter((l) => allowGmOnly || !l.gmOnly);
  const lore = index.lore
    .filter((l) => l.campaignSlug === campaignSlug)
    .filter((l) => allowGmOnly || !l.gmOnly);
  const items = index.items
    .filter((i) => i.campaignSlug === campaignSlug)
    .filter((i) => allowGmOnly || !i.gmOnly);
  const monsters = index.monsters
    .filter(
      (m) =>
        m.campaignSlug === campaignSlug ||
        m.campaigns.some(
          (c) => normalizeEntityName(c) === normalizeEntityName(campaign.title)
        )
    )
    .filter((m) => allowGmOnly || !m.gmOnly);
  const sessions = index.sessions
    .filter((s) => s.campaignSlug === campaignSlug)
    .filter((s) => allowGmOnly || !s.gmOnly)
    .sort((a, b) => a.number - b.number || a.title.localeCompare(b.title));

  const files: NotebookLmFile[] = [];

  // 1. 00_Visao_Geral_e_Grupo
  const overviewParts: string[] = [
    formatCampaignHeader(campaign, "Visão Geral e Grupo", options.profile),
  ];
  const cleanOverviewBody = cleanMarkdownForRag(campaign.rawBody, {
    profile: options.profile,
  });
  if (cleanOverviewBody) {
    overviewParts.push(cleanOverviewBody, "");
  }
  overviewParts.push("## Personagens do Grupo (PCs)", "");
  if (pcs.length === 0) {
    overviewParts.push("Nenhum personagem jogador registrado.", "");
  } else {
    for (const pc of pcs) {
      overviewParts.push(`### ${pc.title}`);
      const metaLines: string[] = [];
      if (pc.player) metaLines.push(`- Jogador: ${pc.player}`);
      if (pc.className) metaLines.push(`- Classe: ${pc.className}`);
      if (pc.level !== undefined) metaLines.push(`- Nível: ${pc.level}`);
      metaLines.push(`- Status: ${pc.status}`);
      if (pc.factions.length > 0) {
        metaLines.push(`- Afiliações: ${pc.factions.join(", ")}`);
      }
      if (pc.sheetSummary) {
        const summaryBits: string[] = [];
        if (pc.sheetSummary.hpMax !== undefined) {
          summaryBits.push(
            `PV ${pc.sheetSummary.hpCurrent ?? pc.sheetSummary.hpMax}/${pc.sheetSummary.hpMax}`
          );
        }
        if (pc.sheetSummary.ac !== undefined) {
          summaryBits.push(`CA ${pc.sheetSummary.ac}`);
        }
        if (summaryBits.length > 0) {
          metaLines.push(`- Ficha 5e: ${summaryBits.join(" | ")}`);
        }
      }
      const pcBacklinks = getEntityBacklinks(index, pc.path);
      const visibleItems = pcBacklinks.items.filter(
        (ref) => allowGmOnly || !ref.gmOnly
      );
      if (visibleItems.length > 0) {
        metaLines.push(
          `- Itens carregados: ${visibleItems.map((i) => i.title).join(", ")}`
        );
      }
      overviewParts.push(...metaLines, "");
      const body = cleanMarkdownForRag(pc.rawBody, { profile: options.profile });
      if (body) overviewParts.push(body, "");
    }
  }
  files.push(
    makeFile(
      `00_Visao_Geral_e_Grupo.${ext}`,
      overviewParts.join("\n"),
      1 + pcs.length
    )
  );

  // 2. 01_NPCs_Compilados (grouped by City + Status + Affiliations)
  const npcParts: string[] = [
    formatCampaignHeader(campaign, "NPCs Compilados", options.profile),
  ];
  if (npcs.length === 0) {
    npcParts.push("Nenhum NPC registrado nesta campanha.", "");
  } else {
    const byCity = new Map<string, typeof npcs>();
    for (const npc of npcs) {
      const cityKey = npc.location?.trim() || "Sem localização definida";
      const list = byCity.get(cityKey) ?? [];
      list.push(npc);
      byCity.set(cityKey, list);
    }
    const sortedCities = Array.from(byCity.keys()).sort((a, b) =>
      a.localeCompare(b)
    );
    for (const city of sortedCities) {
      npcParts.push(`## Local: ${city}`, "");
      const cityNpcs = (byCity.get(city) ?? []).sort((a, b) =>
        a.title.localeCompare(b.title)
      );
      for (const npc of cityNpcs) {
        npcParts.push(`### ${npc.title}`);
        const meta: string[] = [`- Status: ${npc.status}`];
        if (npc.role) meta.push(`- Papel: ${npc.role}`);
        if (npc.location) meta.push(`- Localização: ${npc.location}`);
        if (npc.factions.length > 0) {
          meta.push(`- Afiliações: ${npc.factions.join(", ")}`);
        }
        if (npc.gmOnly) meta.push("- Classificação: Segredo do Mestre");
        npcParts.push(...meta, "");
        const body = cleanMarkdownForRag(npc.rawBody, {
          profile: options.profile,
        });
        if (body) npcParts.push(body, "");
      }
    }
  }
  files.push(
    makeFile(`01_NPCs_Compilados.${ext}`, npcParts.join("\n"), npcs.length)
  );

  // 3. 02_Locais_Compilados (hierarchical tree)
  const locParts: string[] = [
    formatCampaignHeader(campaign, "Locais Compilados", options.profile),
  ];
  if (locations.length === 0) {
    locParts.push("Nenhum local registrado nesta campanha.", "");
  } else {
    const tree = buildLocationTree(locations, index.backlinksByPath);
    const renderNode = (
      node: ReturnType<typeof buildLocationTree>[number],
      depth: number
    ): void => {
      const loc = node.location;
      const headingPrefix = "#".repeat(Math.min(4, depth + 2));
      locParts.push(`${headingPrefix} ${loc.title}`);
      const meta: string[] = [`- Tipo: ${loc.locationType}`];
      if (loc.parent) meta.push(`- Local Pai: ${loc.parent}`);
      const bl = getEntityBacklinks(index, loc.path);
      const visibleResidents = bl.residents.filter(
        (r) => allowGmOnly || !r.gmOnly
      );
      if (visibleResidents.length > 0) {
        meta.push(
          `- NPCs vinculados: ${visibleResidents.map((r) => r.title).join(", ")}`
        );
      }
      locParts.push(...meta, "");
      const body = cleanMarkdownForRag(loc.rawBody, {
        profile: options.profile,
      });
      if (body) locParts.push(body, "");
      for (const child of node.children) {
        renderNode(child, depth + 1);
      }
    };

    for (const root of tree) {
      renderNode(root, 0);
    }
  }
  files.push(
    makeFile(
      `02_Locais_Compilados.${ext}`,
      locParts.join("\n"),
      locations.length
    )
  );

  // 4. 03_Lore_e_Faccoes (including members & items via backlinks)
  const loreParts: string[] = [
    formatCampaignHeader(campaign, "Lore e Facções", options.profile),
  ];
  if (lore.length === 0) {
    loreParts.push("Nenhum registro de lore ou facção nesta campanha.", "");
  } else {
    for (const entry of lore) {
      loreParts.push(`## ${entry.title}`);
      const meta: string[] = [];
      if (entry.category) meta.push(`- Categoria: ${entry.category}`);
      const bl = getEntityBacklinks(index, entry.path);
      const members = bl.members.filter((m) => allowGmOnly || !m.gmOnly);
      const linkedItems = bl.items.filter((i) => allowGmOnly || !i.gmOnly);
      const related = bl.related.filter((r) => allowGmOnly || !r.gmOnly);
      if (members.length > 0) {
        meta.push(`- Membros: ${members.map((m) => m.title).join(", ")}`);
      }
      if (linkedItems.length > 0) {
        meta.push(
          `- Itens conectados: ${linkedItems.map((i) => i.title).join(", ")}`
        );
      }
      if (related.length > 0) {
        meta.push(
          `- Conexões: ${related.map((r) => r.title).join(", ")}`
        );
      }
      if (meta.length > 0) loreParts.push(...meta, "");
      const body = cleanMarkdownForRag(entry.rawBody, {
        profile: options.profile,
      });
      if (body) loreParts.push(body, "");
    }
  }
  files.push(
    makeFile(`03_Lore_e_Faccoes.${ext}`, loreParts.join("\n"), lore.length)
  );

  // 5. 04_Itens_e_Bestiario
  const itemsParts: string[] = [
    formatCampaignHeader(campaign, "Itens e Bestiário", options.profile),
  ];
  itemsParts.push("## Itens & Relíquias", "");
  if (items.length === 0) {
    itemsParts.push("Nenhum item registrado.", "");
  } else {
    for (const item of items) {
      itemsParts.push(`### ${item.title}`);
      const meta: string[] = [];
      if (item.holder) meta.push(`- Posse / Está com: ${item.holder}`);
      if (item.rarity) meta.push(`- Raridade: ${item.rarity}`);
      if (item.category) meta.push(`- Categoria: ${item.category}`);
      if (meta.length > 0) itemsParts.push(...meta, "");
      const body = cleanMarkdownForRag(item.rawBody, {
        profile: options.profile,
      });
      if (body) itemsParts.push(body, "");
    }
  }
  itemsParts.push("## Bestiário da Campanha", "");
  if (monsters.length === 0) {
    itemsParts.push("Nenhuma criatura vinculada a esta campanha.", "");
  } else {
    for (const monster of monsters) {
      itemsParts.push(`### ${monster.title}`);
      const meta: string[] = [];
      if (monster.cr) meta.push(`- ND / CR: ${monster.cr}`);
      if (monster.creatureType) meta.push(`- Tipo: ${monster.creatureType}`);
      if (monster.system) meta.push(`- Sistema: ${monster.system}`);
      if (meta.length > 0) itemsParts.push(...meta, "");
      const body = cleanMarkdownForRag(monster.rawBody, {
        profile: options.profile,
      });
      if (body) itemsParts.push(body, "");
    }
  }
  files.push(
    makeFile(
      `04_Itens_e_Bestiario.${ext}`,
      itemsParts.join("\n"),
      items.length + monsters.length
    )
  );

  // 6. Session Batches: Sessoes_01-10.md, Sessoes_11-20.md, ...
  if (sessions.length > 0) {
    const buckets = new Map<number, SessionRecord[]>();
    for (let i = 0; i < sessions.length; i += 1) {
      const session = sessions[i];
      const effectiveNum = session.number > 0 ? session.number : i + 1;
      const bucketIdx = Math.floor((effectiveNum - 1) / batchSize);
      const list = buckets.get(bucketIdx) ?? [];
      list.push(session);
      buckets.set(bucketIdx, list);
    }

    const sortedBucketKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
    for (const bucketIdx of sortedBucketKeys) {
      const startNum = bucketIdx * batchSize + 1;
      const endNum = (bucketIdx + 1) * batchSize;
      const startLabel = String(startNum).padStart(2, "0");
      const endLabel = String(endNum).padStart(2, "0");
      const batchSessions = buckets.get(bucketIdx) ?? [];

      const sessionParts: string[] = [
        formatCampaignHeader(
          campaign,
          `Sessões ${startLabel}–${endLabel}`,
          options.profile
        ),
      ];

      for (const session of batchSessions) {
        const numLabel = String(session.number || 0).padStart(2, "0");
        sessionParts.push(`## Sessão ${numLabel} — ${session.title}`);
        const meta: string[] = [];
        if (session.date) meta.push(`- Data: ${session.date}`);
        if (session.act) meta.push(`- Ato: ${session.act}`);
        if (session.chapter) meta.push(`- Capítulo: ${session.chapter}`);
        if (session.locations.length > 0) {
          meta.push(`- Locais: ${session.locations.join(", ")}`);
        }
        if (meta.length > 0) sessionParts.push(...meta, "");
        const body = formatSessionBodyForRag(session, options);
        if (body) sessionParts.push(body, "");
      }

      files.push(
        makeFile(
          `Sessoes_${startLabel}-${endLabel}.${ext}`,
          sessionParts.join("\n"),
          batchSessions.length
        )
      );
    }
  }

  return files;
}

/**
 * Compares generated NotebookLM bundle files against the previous `_sync_state.json`.
 */
export function computeBundleDiff(
  generatedFiles: NotebookLmFile[],
  previousSyncState: NotebookLmSyncState | null
): NotebookLmDiffResult {
  const prevFiles = previousSyncState?.files ?? {};
  const generatedNames = new Set<string>();
  const items: NotebookLmDiffItem[] = [];

  let newCount = 0;
  let modifiedCount = 0;
  let unchangedCount = 0;
  let removedCount = 0;
  let totalWords = 0;
  let updateWords = 0;

  for (const file of generatedFiles) {
    generatedNames.add(file.fileName);
    totalWords += file.wordCount;
    const prev = prevFiles[file.fileName];
    let status: NotebookLmDiffStatus;
    if (!prev) {
      status = "new";
      newCount += 1;
      updateWords += file.wordCount;
    } else if (prev.hash !== file.hash) {
      status = "modified";
      modifiedCount += 1;
      updateWords += file.wordCount;
    } else {
      status = "unchanged";
      unchangedCount += 1;
    }

    items.push({
      fileName: file.fileName,
      status,
      wordCount: file.wordCount,
      itemCount: file.itemCount,
      hash: file.hash,
      file,
    });
  }

  for (const prevName of Object.keys(prevFiles).sort()) {
    if (!generatedNames.has(prevName)) {
      removedCount += 1;
      items.push({
        fileName: prevName,
        status: "removed",
        wordCount: 0,
        itemCount: 0,
      });
    }
  }

  return {
    items,
    newCount,
    modifiedCount,
    unchangedCount,
    removedCount,
    totalWords,
    updateWords,
    hasPendingUpdates: newCount > 0 || modifiedCount > 0 || removedCount > 0,
  };
}
