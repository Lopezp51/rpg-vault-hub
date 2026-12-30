import { Platform, type App, type TFile } from "obsidian";
import { parseDnd5eSidecarText } from "../data/sheetParser";
import {
  buildTtrpgSheetTemplate,
  detectTtrpgToolkitBlocks,
  formatSheetNoteFrontmatterRef,
  isSheetNoteFileName,
  resolveSheetNoteTargetPath,
  type TtrpgSheetTemplateInput,
} from "../data/ttrpgSheetTemplate";
import type {
  Dnd5eSheetSummary,
  HubSettings,
  PcRecord,
} from "../data/types";
import type { ResolvedLanguage } from "../i18n/index";
import {
  ensureFolderExists,
  updateEntityFrontmatter,
  type SafeFrontmatterPatch,
} from "./frontmatterWriter";

export const AUTOMATED_DND5E_PLUGIN_ID = "automated-dnd-character-sheet";
export const TTRPG_UI_TOOLKIT_PLUGIN_ID = "ttrpg-ui-toolkit";

interface AutomatedDnd5ePluginLike {
  openSetupForNote?: (
    notePath: string,
    basename: string,
    onLinked?: (characterId: string) => void
  ) => void;
  getCharacterId?: (notePath: string) => string | null;
}

interface AppWithPluginRegistry {
  plugins?: {
    plugins?: Record<string, unknown>;
    enabledPlugins?: Set<string>;
  };
}

export interface AvailableSidecarEntry {
  characterId: string;
  filePath: string;
  name?: string;
  classSummary?: string;
  level?: number;
  edition?: string;
  alreadyLinked: boolean;
}

const IGNORED_SIDECAR_SUFFIXES = [
  ".tmp.json",
  ".last-good.json",
  ".recovery-pending.json",
];

function getAutomatedDnd5ePlugin(
  app: App
): AutomatedDnd5ePluginLike | undefined {
  if (Platform.isMobile) return undefined;
  const registry = (app as unknown as AppWithPluginRegistry).plugins;
  if (!registry) return undefined;
  if (
    registry.enabledPlugins &&
    !registry.enabledPlugins.has(AUTOMATED_DND5E_PLUGIN_ID)
  ) {
    return undefined;
  }
  const instance = registry.plugins?.[AUTOMATED_DND5E_PLUGIN_ID];
  if (!instance || typeof instance !== "object") return undefined;
  return instance as AutomatedDnd5ePluginLike;
}

export interface AvailableSheetNoteEntry {
  path: string;
  fileName: string;
  hasToolkitBlocks: boolean;
  alreadyLinked: boolean;
}

/**
 * Returns true when `ttrpg-ui-toolkit` is installed and enabled (Desktop & Mobile).
 */
export function isTtrpgToolkitPluginAvailable(app: App): boolean {
  const registry = (app as unknown as AppWithPluginRegistry).plugins;
  if (!registry) return false;
  if (
    registry.enabledPlugins &&
    !registry.enabledPlugins.has(TTRPG_UI_TOOLKIT_PLUGIN_ID)
  ) {
    return false;
  }
  return Boolean(registry.plugins?.[TTRPG_UI_TOOLKIT_PLUGIN_ID]);
}

/**
 * Creates a ready-to-play TTRPG UI Toolkit Markdown character sheet for a PC
 * and links it safely via `sheet_note` in the PC's YAML frontmatter.
 */
export async function createTtrpgSheetForPc(
  app: App,
  pc: PcRecord,
  lang: ResolvedLanguage,
  overrides: Partial<TtrpgSheetTemplateInput> = {}
): Promise<TFile> {
  const baseTarget = resolveSheetNoteTargetPath(pc, lang);
  const slashIdx = baseTarget.lastIndexOf("/");
  const folder = slashIdx >= 0 ? baseTarget.slice(0, slashIdx) : "";
  if (folder) {
    await ensureFolderExists(app, folder);
  }

  let filePath = baseTarget;
  let suffix = 2;
  const stem = baseTarget.replace(/\.md$/i, "");
  while (app.vault.getAbstractFileByPath(filePath)) {
    filePath = `${stem} (${suffix}).md`;
    suffix += 1;
  }

  const content = buildTtrpgSheetTemplate({
    name: pc.title,
    campaign: pc.campaign || undefined,
    race: overrides.race ?? pc.combat?.race ?? pc.sheetSummary?.race,
    className: overrides.className ?? pc.className ?? pc.sheetSummary?.classSummary,
    subclass: overrides.subclass ?? pc.combat?.subclass,
    alignment: overrides.alignment ?? pc.combat?.alignment,
    level: overrides.level ?? pc.level ?? pc.sheetSummary?.level ?? 1,
    hp: overrides.hp ?? pc.combat?.maxHp ?? pc.sheetSummary?.hpMax ?? 12,
    ac: overrides.ac ?? pc.combat?.ac ?? pc.sheetSummary?.ac ?? 14,
    hitDie: overrides.hitDie ?? pc.combat?.hitDieType ?? "d10",
    initiative: overrides.initiative ?? pc.combat?.initiative ?? "+2",
    spellDc: overrides.spellDc ?? pc.combat?.spellDc,
    lang,
  });

  const created = await app.vault.create(filePath, content);
  const ref = formatSheetNoteFrontmatterRef(pc.folder, created.path);
  await updateEntityFrontmatter(app, pc.path, { sheet_note: ref });
  return created;
}

/**
 * Links an existing Markdown sheet note to a PC by updating only `sheet_note`
 * in the PC's YAML frontmatter (leaving unknown YAML keys and body untouched).
 */
export async function linkExistingSheetNoteToPc(
  app: App,
  pc: Pick<PcRecord, "path" | "folder">,
  sheetNotePath: string
): Promise<void> {
  const ref = formatSheetNoteFrontmatterRef(pc.folder, sheetNotePath);
  await updateEntityFrontmatter(app, pc.path, { sheet_note: ref });
}

/**
 * Lists candidate Markdown sheet notes inside the PC's folder (and campaign PCs folder)
 * so the user can link an already-existing TTRPG UI Toolkit note in one click.
 */
export async function listCandidateSheetNotes(
  app: App,
  pc: PcRecord,
  linkedSheetPaths: ReadonlySet<string>
): Promise<AvailableSheetNoteEntry[]> {
  const mdFiles = app.vault.getMarkdownFiles();
  const pcFolderPrefix = pc.folder ? `${pc.folder}/` : "";
  const parentFolder = pc.folder.includes("/")
    ? pc.folder.slice(0, pc.folder.lastIndexOf("/"))
    : pc.folder;
  const parentPrefix = parentFolder ? `${parentFolder}/` : "";

  const entries: AvailableSheetNoteEntry[] = [];
  for (const file of mdFiles) {
    if (file.path === pc.path) continue;
    const inPcFolder = pcFolderPrefix ? file.path.startsWith(pcFolderPrefix) : false;
    const inParentFolder = parentPrefix ? file.path.startsWith(parentPrefix) : false;
    if (!inPcFolder && !inParentFolder && !isSheetNoteFileName(file.basename)) {
      continue;
    }

    const cache = app.metadataCache.getFileCache(file);
    const fm = cache?.frontmatter as Record<string, unknown> | undefined;
    const rawType = typeof fm?.type === "string" ? fm.type.toLowerCase() : "";
    const isExplicitSheet =
      rawType === "sheet" || rawType === "ficha" || Boolean(fm?.sheet_for);
    // Skip other main entities (sessions, NPCs, other PCs) unless explicitly marked as sheet
    if (
      !isExplicitSheet &&
      rawType &&
      ["campaign", "session", "npc", "pc", "location", "lore", "item", "monster"].includes(
        rawType
      )
    ) {
      continue;
    }

    let hasToolkitBlocks = false;
    try {
      const content = await app.vault.cachedRead(file);
      hasToolkitBlocks = detectTtrpgToolkitBlocks(content);
    } catch {
      hasToolkitBlocks = false;
    }

    if (!isExplicitSheet && !hasToolkitBlocks && !isSheetNoteFileName(file.basename)) {
      continue;
    }

    entries.push({
      path: file.path,
      fileName: file.basename,
      hasToolkitBlocks,
      alreadyLinked: linkedSheetPaths.has(file.path.toLowerCase()),
    });
  }

  return entries.sort((a, b) => {
    const aLocal = pcFolderPrefix && a.path.startsWith(pcFolderPrefix) ? 1 : 0;
    const bLocal = pcFolderPrefix && b.path.startsWith(pcFolderPrefix) ? 1 : 0;
    if (aLocal !== bLocal) return bLocal - aLocal;
    if (a.hasToolkitBlocks !== b.hasToolkitBlocks) {
      return a.hasToolkitBlocks ? -1 : 1;
    }
    if (a.alreadyLinked !== b.alreadyLinked) {
      return a.alreadyLinked ? 1 : -1;
    }
    return a.fileName.localeCompare(b.fileName);
  });
}

/**
 * Returns true when running on Desktop and `automated-dnd-character-sheet`
 * is installed and actively loaded in Obsidian.
 */
export function isDnd5eSheetPluginAvailable(app: App): boolean {
  return Boolean(getAutomatedDnd5ePlugin(app));
}

/**
 * Triggers `automated-dnd-character-sheet`'s native setup modal for an existing
 * PC note. Writes ONLY YAML frontmatter links (`character_id`, `character_sheet`)
 * and sidecar JSON — leaving the Markdown diary body untouched.
 */
export function openDnd5eSetupForPcNote(
  app: App,
  pcPath: string,
  pcTitle: string,
  onLinked?: (characterId: string) => void
): boolean {
  const plugin = getAutomatedDnd5ePlugin(app);
  if (!plugin || typeof plugin.openSetupForNote !== "function") {
    return false;
  }
  plugin.openSetupForNote(pcPath, pcTitle, onLinked);
  return true;
}

/**
 * Lists sidecar JSON files in `settings.sheetDataFolder` so the user can link
 * an already-created 5e sheet to a PC note. Respects uniqueness by marking IDs
 * already linked to another note in the vault.
 */
export async function listAvailableSidecarFiles(
  app: App,
  settings: HubSettings,
  linkedIds: ReadonlySet<string>
): Promise<AvailableSidecarEntry[]> {
  const folder = settings.sheetDataFolder.replace(/^\/+|\/+$/g, "");
  if (!folder) return [];

  try {
    const exists = await app.vault.adapter.exists(folder);
    if (!exists) return [];
    const listing = await app.vault.adapter.list(folder);
    const entries: AvailableSidecarEntry[] = [];

    for (const filePath of listing.files) {
      const lower = filePath.toLowerCase();
      if (!lower.endsWith(".json")) continue;
      if (IGNORED_SIDECAR_SUFFIXES.some((sfx) => lower.endsWith(sfx))) {
        continue;
      }
      const fileName = filePath.split("/").pop() ?? "";
      const characterId = fileName.slice(0, -5).trim();
      if (!characterId) continue;

      let summary: Dnd5eSheetSummary | undefined;
      try {
        const raw = await app.vault.adapter.read(filePath);
        summary = parseDnd5eSidecarText(raw, undefined, characterId);
      } catch {
        summary = undefined;
      }

      entries.push({
        characterId,
        filePath,
        name: summary?.name,
        classSummary: summary?.classSummary,
        level: summary?.level,
        edition: summary?.edition,
        alreadyLinked: linkedIds.has(characterId.toLowerCase()),
      });
    }

    return entries.sort((a, b) => {
      if (a.alreadyLinked !== b.alreadyLinked) {
        return a.alreadyLinked ? 1 : -1;
      }
      const aLabel = a.name ?? a.characterId;
      const bLabel = b.name ?? b.characterId;
      return aLabel.localeCompare(bLabel);
    });
  } catch {
    return [];
  }
}

/**
 * Links an existing 5e sidecar JSON to a PC Markdown note by updating only its
 * YAML frontmatter (never discarding unknown fields or altering the body).
 */
export async function linkExistingSidecarToPc(
  app: App,
  pcPath: string,
  entry: AvailableSidecarEntry
): Promise<void> {
  const patch: SafeFrontmatterPatch = {
    character_sheet: "dnd5e-v2",
    character_id: entry.characterId,
  };
  if (entry.name) patch.character_name = entry.name;
  if (entry.level !== undefined) patch.character_level = entry.level;
  if (entry.edition) patch.character_edition = entry.edition;
  await updateEntityFrontmatter(app, pcPath, patch);
}

/**
 * Strictly READ-ONLY reader for `automated-dnd-character-sheet` sidecar JSON files.
 * Never mutates or creates external character data files.
 */
export async function readCharacterSheetSidecar(
  app: App,
  characterId: string,
  settings: HubSettings,
  existing?: Dnd5eSheetSummary
): Promise<Dnd5eSheetSummary | undefined> {
  if (!settings.enableSheetSidecarRead || !characterId.trim()) {
    return existing;
  }

  const folder = settings.sheetDataFolder.replace(/^\/+|\/+$/g, "");
  const sidecarPath = folder
    ? `${folder}/${characterId.trim()}.json`
    : `${characterId.trim()}.json`;

  try {
    const exists = await app.vault.adapter.exists(sidecarPath);
    if (!exists) return existing;
    const rawText = await app.vault.adapter.read(sidecarPath);
    return parseDnd5eSidecarText(rawText, existing, characterId.trim());
  } catch {
    // Defensive read-only fallback: never block scanning if an external file is locked/corrupt
    return existing;
  }
}

/**
 * Enriches PC records with read-only HP/AC/Class/Level/Abilities/Skills/Spells
 * summaries from `automated-dnd-character-sheet` when opt-in sidecar reading is enabled.
 */
export async function enrichPcsWithCharacterSheets(
  app: App,
  pcs: PcRecord[],
  settings: HubSettings
): Promise<void> {
  if (!settings.enableSheetSidecarRead) return;

  for (const pc of pcs) {
    if (!pc.characterId) continue;
    const summary = await readCharacterSheetSidecar(
      app,
      pc.characterId,
      settings,
      pc.sheetSummary
    );
    if (!summary) continue;

    pc.sheetSummary = summary;
    if (!pc.className && summary.classSummary) {
      pc.className = summary.classSummary;
    }
    if (pc.level === undefined && summary.level !== undefined) {
      pc.level = summary.level;
    }
  }
}
