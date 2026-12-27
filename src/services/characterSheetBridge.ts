import type { App } from "obsidian";
import { parseDnd5eSidecarText } from "../data/sheetParser";
import type {
  Dnd5eSheetSummary,
  HubSettings,
  PcRecord,
} from "../data/types";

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
 * Enriches PC records with read-only HP/AC/Class/Level/Abilities summaries
 * from `automated-dnd-character-sheet` when opt-in sidecar reading is enabled.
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
