import type { App, TFile } from "obsidian";
import { computeBacklinks } from "../data/backlinks";
import {
  normalizeEntityName,
  parseEntityFromNote,
  slugify,
} from "../data/schema";
import { enrichPcsWithCharacterSheets } from "./characterSheetBridge";
import type {
  AnyEntityRecord,
  CampaignRecord,
  HubSettings,
  ItemRecord,
  LocationRecord,
  LoreRecord,
  MonsterRecord,
  NpcRecord,
  PcRecord,
  SatelliteNote,
  SessionRecord,
  VaultIndex,
} from "../data/types";

function getParentFolder(filePath: string): string {
  const idx = filePath.lastIndexOf("/");
  return idx >= 0 ? filePath.slice(0, idx) : "";
}

function getFileBaseName(file: TFile): string {
  return file.basename;
}

function classifySatelliteKind(fileName: string): SatelliteNote["kind"] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".excalidraw") || lower.includes("excalidraw")) {
    return "excalidraw";
  }
  if (lower.includes("quote") || lower.includes("citac") || lower.includes("citaç") || lower.includes("frase")) {
    return "quotes";
  }
  if (lower.includes("lembrete") || lower.includes("reminder") || lower.includes("todo") || lower.includes("objetivo")) {
    return "reminders";
  }
  return "notes";
}

function inferCampaignNameFromPath(
  filePath: string,
  campaignsFolder: string,
  campaignByFolder: Map<string, CampaignRecord>
): string | undefined {
  // Check exact parent folder match against known campaign folders
  for (const [folderPath, campaign] of campaignByFolder.entries()) {
    if (folderPath && (filePath === folderPath || filePath.startsWith(`${folderPath}/`))) {
      return campaign.title;
    }
  }
  // Fallback: Campanhas/<CampaignFolder>/...
  const prefix = `${campaignsFolder}/`;
  if (filePath.startsWith(prefix)) {
    const rest = filePath.slice(prefix.length);
    const firstSlash = rest.indexOf("/");
    if (firstSlash > 0) {
      return rest.slice(0, firstSlash);
    }
  }
  return undefined;
}

export async function scanVaultIndex(
  app: App,
  settings: HubSettings
): Promise<VaultIndex> {
  const markdownFiles = app.vault.getMarkdownFiles();
  const campaignsFolder = settings.campaignsFolder;
  const supplementsFolder = settings.supplementsFolder;
  const exportPrefix = `${settings.notebookLmExportFolder}/`;

  const campaigns: CampaignRecord[] = [];
  const sessions: SessionRecord[] = [];
  const npcs: NpcRecord[] = [];
  const pcs: PcRecord[] = [];
  const locations: LocationRecord[] = [];
  const lore: LoreRecord[] = [];
  const items: ItemRecord[] = [];
  const monsters: MonsterRecord[] = [];

  const campaignByFolder = new Map<string, CampaignRecord>();
  const nonEntityFiles: TFile[] = [];

  // Pass 1: discover campaign notes first so child notes inherit campaign metadata accurately
  const relevantFiles: TFile[] = [];
  for (const file of markdownFiles) {
    if (file.path.startsWith(exportPrefix)) continue;
    if (file.path.startsWith("_mapeamento/")) continue;
    relevantFiles.push(file);

    const cache = app.metadataCache.getFileCache(file);
    const fm = cache?.frontmatter as Record<string, unknown> | undefined;
    const isCampaignCandidate =
      fm?.type === "campaign" ||
      fm?.tipo === "campanha" ||
      file.basename.toLowerCase() === "_campanha" ||
      file.basename.toLowerCase() === "_campaign";

    if (isCampaignCandidate) {
      const body = await app.vault.cachedRead(file);
      const parsed = parseEntityFromNote({
        path: file.path,
        fileName: getFileBaseName(file),
        folder: getParentFolder(file.path),
        mtime: file.stat.mtime,
        frontmatter: fm,
        body,
      });
      if (parsed && parsed.type === "campaign") {
        campaigns.push(parsed);
        campaignByFolder.set(parsed.folderPath, parsed);
      }
    }
  }

  const seenCampaignPaths = new Set(campaigns.map((c) => c.path));

  // Pass 2: parse all other RPG notes
  for (const file of relevantFiles) {
    if (seenCampaignPaths.has(file.path)) continue;

    // Only consider notes under campaignsFolder, supplementsFolder, or notes with explicit RPG frontmatter
    const cache = app.metadataCache.getFileCache(file);
    const fm = cache?.frontmatter as Record<string, unknown> | undefined;
    const inKnownRoot =
      file.path.startsWith(`${campaignsFolder}/`) ||
      file.path.startsWith(`${supplementsFolder}/`);

    const hasExplicitRpgFrontmatter = Boolean(
      fm &&
        (fm.type ||
          fm.tipo ||
          fm.character_sheet ||
          fm.character_id ||
          fm.campaign ||
          fm.campanha)
    );

    if (!inKnownRoot && !hasExplicitRpgFrontmatter) continue;

    // Skip excalidraw files as main entities, keep as potential satellite notes
    if (file.basename.toLowerCase().endsWith(".excalidraw")) {
      nonEntityFiles.push(file);
      continue;
    }

    const body = await app.vault.cachedRead(file);
    const fallbackCampaignName = inferCampaignNameFromPath(
      file.path,
      campaignsFolder,
      campaignByFolder
    );

    const parsed = parseEntityFromNote({
      path: file.path,
      fileName: getFileBaseName(file),
      folder: getParentFolder(file.path),
      mtime: file.stat.mtime,
      frontmatter: fm,
      body,
      fallbackCampaignName,
    });

    if (!parsed) {
      nonEntityFiles.push(file);
      continue;
    }

    switch (parsed.type) {
      case "campaign":
        campaigns.push(parsed);
        campaignByFolder.set(parsed.folderPath, parsed);
        break;
      case "session":
        sessions.push(parsed);
        break;
      case "npc":
        npcs.push(parsed);
        break;
      case "pc":
        pcs.push(parsed);
        break;
      case "location":
        locations.push(parsed);
        break;
      case "lore":
        lore.push(parsed);
        break;
      case "item":
        items.push(parsed);
        break;
      case "monster":
        monsters.push(parsed);
        break;
    }
  }

  // Pass 3: Detect satellite notes for PCs (especially is_mine: true) living in dedicated character folders
  for (const pc of pcs) {
    if (!pc.folder) continue;
    // Check if the PC sits inside a dedicated subfolder (not directly in PCs/ or Campaign root)
    const folderLastSegment = pc.folder.split("/").pop()?.toLowerCase() ?? "";
    const isGenericPcFolder =
      folderLastSegment === "pcs" ||
      folderLastSegment === "personagens" ||
      folderLastSegment === "grupo" ||
      folderLastSegment === "party";
    if (isGenericPcFolder) continue;

    const satellites: SatelliteNote[] = [];
    for (const file of nonEntityFiles) {
      if (file.path === pc.path) continue;
      if (getParentFolder(file.path) === pc.folder) {
        const cleanTitle = file.basename.replace(/\.excalidraw$/i, "");
        satellites.push({
          path: file.path,
          fileName: file.basename,
          title: cleanTitle,
          kind: classifySatelliteKind(file.basename),
          mtime: file.stat.mtime,
        });
      }
    }
    satellites.sort((a, b) => a.title.localeCompare(b.title));
    pc.satelliteNotes = satellites;
  }

  // Pass 4: Read-only sidecar JSON summary for automated-dnd-character-sheet (when opt-in enabled)
  await enrichPcsWithCharacterSheets(app, pcs, settings);

  // Ensure any campaign referenced by notes without a `_campanha.md` is gracefully synthesized if needed
  const knownSlugs = new Set(campaigns.map((c) => c.slug));
  for (const record of [...sessions, ...npcs, ...pcs, ...locations, ...lore, ...items]) {
    if (!record.campaign || knownSlugs.has(record.campaignSlug)) continue;
    const folderGuess = `${campaignsFolder}/${record.campaign}`;
    knownSlugs.add(record.campaignSlug);
    campaigns.push({
      id: `${folderGuess}/_campanha.md`,
      path: `${folderGuess}/_campanha.md`,
      fileName: "_campanha",
      folder: folderGuess,
      folderPath: folderGuess,
      type: "campaign",
      title: record.campaign,
      slug: slugify(record.campaign),
      campaign: record.campaign,
      campaignSlug: slugify(record.campaign),
      system: "RPG",
      role: "player",
      status: "active",
      setting: "",
      gallery: [],
      gmOnly: false,
      tags: [],
      mtime: record.mtime,
      bodyExcerpt: "",
      rawBody: "",
      wikilinks: [],
      extraFrontmatterKeys: [],
    });
  }

  // Stable sorting
  campaigns.sort((a, b) => {
    const statusOrder = { active: 0, paused: 1, planned: 2, completed: 3 };
    const diff = statusOrder[a.status] - statusOrder[b.status];
    return diff !== 0 ? diff : b.mtime - a.mtime;
  });
  sessions.sort((a, b) => a.number - b.number || a.title.localeCompare(b.title));
  npcs.sort((a, b) => a.title.localeCompare(b.title));
  pcs.sort((a, b) => Number(b.isMine) - Number(a.isMine) || a.title.localeCompare(b.title));
  locations.sort((a, b) => a.title.localeCompare(b.title));
  lore.sort((a, b) => a.title.localeCompare(b.title));
  items.sort((a, b) => a.title.localeCompare(b.title));
  monsters.sort((a, b) => a.title.localeCompare(b.title));

  const byPath: Record<string, AnyEntityRecord> = {};
  const byName: Record<string, AnyEntityRecord[]> = {};

  const all: AnyEntityRecord[] = [
    ...campaigns,
    ...sessions,
    ...npcs,
    ...pcs,
    ...locations,
    ...lore,
    ...items,
    ...monsters,
  ];

  for (const entity of all) {
    byPath[entity.path] = entity;
    const keys = [
      normalizeEntityName(entity.title),
      normalizeEntityName(entity.fileName),
    ];
    for (const key of keys) {
      if (!key) continue;
      if (!byName[key]) byName[key] = [];
      if (!byName[key].some((e) => e.path === entity.path)) {
        byName[key].push(entity);
      }
    }
  }

  const backlinksByPath = computeBacklinks({
    sessions,
    npcs,
    pcs,
    locations,
    lore,
    items,
    monsters,
  });

  return {
    campaigns,
    sessions,
    npcs,
    pcs,
    locations,
    lore,
    items,
    monsters,
    byPath,
    byName,
    backlinksByPath,
    indexedAt: Date.now(),
  };
}

export function resolveVaultImageSrc(
  app: App,
  imageRef: string | undefined,
  sourcePath: string
): string | undefined {
  if (!imageRef) return undefined;
  const trimmed = imageRef.trim();
  if (!trimmed) return undefined;
  if (/^(https?:|data:|app:)/i.test(trimmed)) {
    return trimmed;
  }

  const direct = app.vault.getAbstractFileByPath(trimmed);
  if (direct && "extension" in direct) {
    return app.vault.getResourcePath(direct as TFile);
  }

  const linked = app.metadataCache.getFirstLinkpathDest(trimmed, sourcePath);
  if (linked) {
    return app.vault.getResourcePath(linked);
  }

  return undefined;
}
