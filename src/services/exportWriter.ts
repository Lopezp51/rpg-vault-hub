import type { App } from "obsidian";
import type {
  NotebookLmDiffResult,
  NotebookLmFile,
  NotebookLmSyncFileEntry,
  NotebookLmSyncState,
} from "../data/notebooklm";
import type { HubSettings, NotebookLmProfile } from "../data/types";

export interface NotebookLmWriteSummary {
  baseFolder: string;
  updateFolder: string;
  writtenCount: number;
  updateCount: number;
  removedCount: number;
}

interface ElectronShellLike {
  openPath?: (fullPath: string) => Promise<string> | void;
}

interface WindowWithRequire {
  require?: (mod: string) => { shell?: ElectronShellLike } | undefined;
}

interface AdapterWithBasePath {
  getBasePath?: () => string;
}

function cleanFolder(path: string): string {
  return path.replace(/^\/+|\/+$/g, "");
}

export function getExportBaseFolder(
  settings: HubSettings,
  campaignSlug: string,
  profile: NotebookLmProfile
): string {
  const root = cleanFolder(settings.notebookLmExportFolder) || "_exports/notebooklm";
  return `${root}/${campaignSlug}/${profile}`;
}

export function getExportUpdateFolder(
  settings: HubSettings,
  campaignSlug: string,
  profile: NotebookLmProfile
): string {
  return `${getExportBaseFolder(settings, campaignSlug, profile)}/para-atualizar`;
}

export function getSyncStatePath(
  settings: HubSettings,
  campaignSlug: string,
  profile: NotebookLmProfile
): string {
  return `${getExportBaseFolder(settings, campaignSlug, profile)}/_sync_state.json`;
}

async function ensureAdapterFolder(app: App, folderPath: string): Promise<void> {
  const clean = cleanFolder(folderPath);
  if (!clean) return;
  const segments = clean.split("/");
  let current = "";
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment;
    const exists = await app.vault.adapter.exists(current);
    if (!exists) {
      try {
        await app.vault.adapter.mkdir(current);
      } catch {
        // Ignore concurrent folder creation
      }
    }
  }
}

export async function readNotebookLmSyncState(
  app: App,
  settings: HubSettings,
  campaignSlug: string,
  profile: NotebookLmProfile
): Promise<NotebookLmSyncState | null> {
  const statePath = getSyncStatePath(settings, campaignSlug, profile);
  try {
    if (!(await app.vault.adapter.exists(statePath))) {
      return null;
    }
    const rawText = await app.vault.adapter.read(statePath);
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;
    if (!obj.files || typeof obj.files !== "object") return null;

    const files: Record<string, NotebookLmSyncFileEntry> = {};
    for (const [name, entry] of Object.entries(
      obj.files as Record<string, unknown>
    )) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      if (typeof e.hash === "string") {
        files[name] = {
          hash: e.hash,
          wordCount: typeof e.wordCount === "number" ? e.wordCount : 0,
        };
      }
    }

    return {
      campaignSlug:
        typeof obj.campaignSlug === "string" ? obj.campaignSlug : campaignSlug,
      profile:
        obj.profile === "gm" || obj.profile === "player"
          ? obj.profile
          : profile,
      syncedAt:
        typeof obj.syncedAt === "string"
          ? obj.syncedAt
          : new Date().toISOString(),
      files,
    };
  } catch {
    return null;
  }
}

export async function writeNotebookLmExport(
  app: App,
  settings: HubSettings,
  campaignSlug: string,
  profile: NotebookLmProfile,
  diffResult: NotebookLmDiffResult
): Promise<NotebookLmWriteSummary> {
  const baseFolder = getExportBaseFolder(settings, campaignSlug, profile);
  const updateFolder = getExportUpdateFolder(settings, campaignSlug, profile);

  await ensureAdapterFolder(app, baseFolder);
  await ensureAdapterFolder(app, updateFolder);

  // Clean previous files inside para-atualizar/ so only current new/modified remain
  try {
    const listed = await app.vault.adapter.list(updateFolder);
    for (const oldFile of listed.files) {
      await app.vault.adapter.remove(oldFile);
    }
  } catch {
    // Folder might be empty or freshly created
  }

  let writtenCount = 0;
  let updateCount = 0;
  let removedCount = 0;

  for (const item of diffResult.items) {
    if (item.status === "removed") {
      const obsoletePath = `${baseFolder}/${item.fileName}`;
      try {
        if (await app.vault.adapter.exists(obsoletePath)) {
          await app.vault.adapter.remove(obsoletePath);
          removedCount += 1;
        }
      } catch {
        // Ignore if already removed
      }
      continue;
    }

    if (!item.file) continue;

    // Write full package in base folder
    await app.vault.adapter.write(
      `${baseFolder}/${item.file.fileName}`,
      item.file.content
    );
    writtenCount += 1;

    // Copy only new & modified packages into para-atualizar/
    if (item.status === "new" || item.status === "modified") {
      await app.vault.adapter.write(
        `${updateFolder}/${item.file.fileName}`,
        item.file.content
      );
      updateCount += 1;
    }
  }

  return {
    baseFolder,
    updateFolder,
    writtenCount,
    updateCount,
    removedCount,
  };
}

export async function markNotebookLmSynced(
  app: App,
  settings: HubSettings,
  campaignSlug: string,
  profile: NotebookLmProfile,
  files: NotebookLmFile[]
): Promise<NotebookLmSyncState> {
  const baseFolder = getExportBaseFolder(settings, campaignSlug, profile);
  const statePath = getSyncStatePath(settings, campaignSlug, profile);

  await ensureAdapterFolder(app, baseFolder);

  const entries: Record<string, NotebookLmSyncFileEntry> = {};
  for (const file of files) {
    entries[file.fileName] = {
      hash: file.hash,
      wordCount: file.wordCount,
    };
  }

  const nextState: NotebookLmSyncState = {
    campaignSlug,
    profile,
    syncedAt: new Date().toISOString(),
    files: entries,
  };

  await app.vault.adapter.write(statePath, JSON.stringify(nextState, null, 2));
  return nextState;
}

/**
 * Desktop-safe helper to reveal a vault-relative folder in the OS file manager.
 * Returns false gracefully on Mobile or environments without Electron shell.
 */
export function openFolderInSystemExplorer(
  app: App,
  vaultRelativeFolder: string
): boolean {
  try {
    const adapter = app.vault.adapter as unknown as AdapterWithBasePath;
    if (typeof adapter.getBasePath !== "function") {
      return false;
    }
    const basePath = adapter.getBasePath();
    if (!basePath) return false;

    const win = window as unknown as WindowWithRequire;
    const electron = win.require?.("electron");
    const openPath = electron?.shell?.openPath;
    if (typeof openPath !== "function") {
      return false;
    }

    const sep = basePath.includes("\\") ? "\\" : "/";
    const normalizedRel = cleanFolder(vaultRelativeFolder).replace(/[/\\]+/g, sep);
    const trimmedBase = basePath.replace(/[/\\]+$/, "");
    const fullPath = `${trimmedBase}${sep}${normalizedRel}`;

    void openPath(fullPath);
    return true;
  } catch {
    return false;
  }
}
