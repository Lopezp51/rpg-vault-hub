import type { App, TFile } from "obsidian";
import { computeBacklinks } from "../data/backlinks";
import { isBackpackNoteFileName } from "../data/inventory";
import {
  classifyCharacterBookChapter,
  normalizeEntityName,
  parseEntityFromNote,
  slugify,
  sortCharacterBookChapters,
  stripWikilink,
} from "../data/schema";
import {
  detectTtrpgToolkitBlocks,
  isSheetNoteFileName,
} from "../data/ttrpgSheetTemplate";
import { enrichPcsWithCharacterSheets } from "./characterSheetBridge";
import type {
  AnyEntityRecord,
  CampaignRecord,
  CharacterBookChapter,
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
  if (isSheetNoteFileName(fileName)) {
    return "sheet";
  }
  if (lower.includes("quote") || lower.includes("citac") || lower.includes("citaç") || lower.includes("frase")) {
    return "quotes";
  }
  if (lower.includes("lembrete") || lower.includes("reminder") || lower.includes("todo") || lower.includes("objetivo")) {
    return "reminders";
  }
  return "notes";
}

function resolveSheetNotePath(
  app: App,
  pc: PcRecord,
  satellites: readonly SatelliteNote[]
): string | undefined {
  if (pc.sheetNoteRef) {
    const cleaned = stripWikilink(pc.sheetNoteRef).trim().replace(/^\/+/, "");
    if (cleaned) {
      const candidates: string[] = [];
      const withMd = cleaned.toLowerCase().endsWith(".md")
        ? cleaned
        : `${cleaned}.md`;
      if (pc.folder && !cleaned.includes("/")) {
        candidates.push(`${pc.folder}/${withMd}`);
      }
      candidates.push(withMd);
      for (const candidate of candidates) {
        const hit = app.vault.getAbstractFileByPath(candidate);
        if (hit && "extension" in hit) {
          return hit.path;
        }
      }
      const linkTarget = app.metadataCache.getFirstLinkpathDest(
        cleaned.replace(/\.md$/i, ""),
        pc.path
      );
      if (linkTarget) {
        return linkTarget.path;
      }
    }
  }

  const sheetSatellites = satellites.filter((s) => s.kind === "sheet");
  if (sheetSatellites.length > 0) {
    const exact = sheetSatellites.find((s) => {
      const norm = s.fileName.trim().toLowerCase();
      return norm === "ficha" || norm === "sheet" || norm === "ficha completa";
    });
    return (exact ?? sheetSatellites[0]).path;
  }

  if (detectTtrpgToolkitBlocks(pc.rawBody)) {
    return pc.path;
  }

  return undefined;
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
  const nonEntityFiles: {
    file: TFile;
    frontmatter?: Record<string, unknown>;
    body: string;
  }[] = [];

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
      nonEntityFiles.push({ file, frontmatter: fm, body: "" });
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
      nonEntityFiles.push({ file, frontmatter: fm, body });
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

  // Pass 3: Detect satellite notes for PCs and resolve linked/embedded TTRPG sheet notes
  for (const pc of pcs) {
    const folderLastSegment = pc.folder
      ? pc.folder.split("/").pop()?.toLowerCase() ?? ""
      : "";
    const isGenericPcFolder =
      !pc.folder ||
      folderLastSegment === "pcs" ||
      folderLastSegment === "personagens" ||
      folderLastSegment === "grupo" ||
      folderLastSegment === "party";

    const satellites: SatelliteNote[] = [];
    const bookChapters: CharacterBookChapter[] = [];
    let backpackNotePath: string | undefined;
    if (!isGenericPcFolder) {
      for (const entry of nonEntityFiles) {
        const { file, frontmatter, body } = entry;
        if (file.path === pc.path) continue;
        if (!file.path.startsWith(`${pc.folder}/`)) continue;

        const fileFolder = getParentFolder(file.path);
        const fmType =
          typeof frontmatter?.type === "string"
            ? frontmatter.type.trim().toLowerCase()
            : typeof frontmatter?.tipo === "string"
            ? frontmatter.tipo.trim().toLowerCase()
            : "";
        if (
          fmType === "backpack" ||
          fmType === "mochila" ||
          fmType === "inventory" ||
          fmType === "inventario" ||
          Boolean(frontmatter?.backpack_for || frontmatter?.mochila_de) ||
          (fileFolder === pc.folder && isBackpackNoteFileName(file.basename))
        ) {
          if (!backpackNotePath) {
            backpackNotePath = file.path;
          }
          continue;
        }

        const chapter = classifyCharacterBookChapter({
          path: file.path,
          fileName: file.basename,
          folder: fileFolder,
          pcFolder: pc.folder,
          frontmatter,
          body,
          mtime: file.stat.mtime,
        });

        if (chapter) {
          bookChapters.push(chapter);
          continue;
        }

        if (fileFolder === pc.folder) {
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
      pc.bookChapters = sortCharacterBookChapters(bookChapters);
    } else if (pc.folder) {
      const expectedGenericName = `${pc.title} - Mochila`.toLowerCase();
      for (const entry of nonEntityFiles) {
        const { file, frontmatter } = entry;
        if (getParentFolder(file.path) !== pc.folder) continue;
        const backFor =
          typeof frontmatter?.backpack_for === "string"
            ? stripWikilink(frontmatter.backpack_for).toLowerCase()
            : "";
        if (
          file.basename.toLowerCase() === expectedGenericName ||
          (backFor && backFor === pc.title.toLowerCase())
        ) {
          backpackNotePath = file.path;
          break;
        }
      }
    }

    pc.backpackNotePath = backpackNotePath;
    pc.sheetNotePath = resolveSheetNotePath(app, pc, satellites);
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
