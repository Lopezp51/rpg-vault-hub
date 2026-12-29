import { TFile, type App } from "obsidian";
import {
  buildOrganizedImagePath,
  filterCandidateImages,
  getImageExtension,
  getMimeExtension,
  getRecentImages,
  isLooseImagePath,
  sanitizeImageBaseName,
  type ImageCategoryId,
} from "../data/imageOrganizer";
import {
  ensureFolderExists,
  updateEntityFrontmatter,
} from "./frontmatterWriter";

export interface VaultImageCandidate {
  file: TFile;
  path: string;
  name: string;
  basename: string;
  extension: string;
  mtime: number;
  isLoose: boolean;
  previewUrl: string;
}

export type ImageLinkMode = "cover" | "gallery";

function mapVaultImageFiles(app: App, assetsRoot = "assets"): VaultImageCandidate[] {
  return app.vault.getFiles().map((file) => ({
    file,
    path: file.path,
    name: file.name,
    basename: file.basename,
    extension: file.extension || getImageExtension(file.path),
    mtime: file.stat.mtime,
    isLoose: isLooseImagePath(file.path, assetsRoot),
    previewUrl: app.vault.getResourcePath(file),
  }));
}

export function listVaultImages(
  app: App,
  includeOrganized: boolean,
  assetsRoot = "assets"
): VaultImageCandidate[] {
  return filterCandidateImages(
    mapVaultImageFiles(app, assetsRoot),
    includeOrganized,
    assetsRoot
  );
}

export function listRecentVaultImages(
  app: App,
  limit = 10,
  assetsRoot = "assets"
): VaultImageCandidate[] {
  return getRecentImages(mapVaultImageFiles(app, assetsRoot), limit);
}

export function countLooseVaultImages(app: App, assetsRoot = "assets"): number {
  let count = 0;
  for (const file of app.vault.getFiles()) {
    if (isLooseImagePath(file.path, assetsRoot)) {
      count += 1;
    }
  }
  return count;
}

async function linkImageToEntity(
  app: App,
  entityPath: string,
  imagePath: string,
  mode: ImageLinkMode
): Promise<void> {
  if (mode === "gallery") {
    const abstract = app.vault.getAbstractFileByPath(entityPath);
    if (!(abstract instanceof TFile)) return;
    await app.fileManager.processFrontMatter(
      abstract,
      (fm: Record<string, unknown>) => {
        const existing = Array.isArray(fm.gallery)
          ? fm.gallery.map((v) => String(v))
          : typeof fm.gallery === "string" && fm.gallery.trim()
          ? [fm.gallery.trim()]
          : [];
        if (!existing.includes(imagePath)) {
          existing.push(imagePath);
        }
        fm.gallery = existing;
      }
    );
    return;
  }

  await updateEntityFrontmatter(app, entityPath, {
    cover: imagePath,
  });
}

function resolveUniqueTargetPath(
  app: App,
  params: {
    campaignFolderName: string;
    category: ImageCategoryId;
    baseName: string;
    extension: string;
    assetsRoot: string;
    currentPath?: string;
  }
): string {
  const safeBase = sanitizeImageBaseName(params.baseName);
  let targetPath = buildOrganizedImagePath({
    campaignFolderName: params.campaignFolderName,
    category: params.category,
    baseName: safeBase,
    extension: params.extension,
    assetsRoot: params.assetsRoot,
  });

  if (params.currentPath && targetPath === params.currentPath) {
    return targetPath;
  }

  let suffix = 2;
  while (app.vault.getAbstractFileByPath(targetPath)) {
    targetPath = buildOrganizedImagePath({
      campaignFolderName: params.campaignFolderName,
      category: params.category,
      baseName: `${safeBase} (${suffix})`,
      extension: params.extension,
      assetsRoot: params.assetsRoot,
    });
    suffix += 1;
  }

  return targetPath;
}

export interface OrganizeImageParams {
  file: TFile;
  campaignFolderName: string;
  category: ImageCategoryId;
  newBaseName: string;
  linkToEntityPath?: string;
  linkMode?: ImageLinkMode;
  assetsRoot?: string;
}

export interface OrganizeImageResult {
  oldPath: string;
  newPath: string;
  linkedEntityPath?: string;
}

export async function organizeVaultImage(
  app: App,
  params: OrganizeImageParams
): Promise<OrganizeImageResult> {
  const { file, campaignFolderName, category, newBaseName, linkToEntityPath } =
    params;
  const assetsRoot = params.assetsRoot ?? "assets";
  const ext = file.extension || getImageExtension(file.path) || "png";

  const targetPath = resolveUniqueTargetPath(app, {
    campaignFolderName,
    category,
    baseName: newBaseName || file.basename,
    extension: ext,
    assetsRoot,
    currentPath: file.path,
  });

  const targetFolder = targetPath.includes("/")
    ? targetPath.slice(0, targetPath.lastIndexOf("/"))
    : "";
  if (targetFolder) {
    await ensureFolderExists(app, targetFolder);
  }

  const oldPath = file.path;

  if (targetPath !== oldPath) {
    // Preserves wikilinks & markdown references across the vault
    await app.fileManager.renameFile(file, targetPath);
  }

  if (linkToEntityPath) {
    await linkImageToEntity(
      app,
      linkToEntityPath,
      targetPath,
      params.linkMode ?? "cover"
    );
  }

  return {
    oldPath,
    newPath: targetPath,
    linkedEntityPath: linkToEntityPath,
  };
}

export interface ImportNewImageParams {
  data: ArrayBuffer;
  originalName?: string;
  mimeType?: string;
  campaignFolderName: string;
  category: ImageCategoryId;
  newBaseName: string;
  linkToEntityPath?: string;
  linkMode?: ImageLinkMode;
  assetsRoot?: string;
}

export interface ImportNewImageResult {
  newPath: string;
  fileName: string;
  linkedEntityPath?: string;
}

export async function importNewVaultImage(
  app: App,
  params: ImportNewImageParams
): Promise<ImportNewImageResult> {
  const assetsRoot = params.assetsRoot ?? "assets";
  const extFromName = params.originalName
    ? getImageExtension(params.originalName)
    : "";
  const ext = extFromName || getMimeExtension(params.mimeType);
  const fallbackBase = params.originalName
    ? sanitizeImageBaseName(params.originalName)
    : `imagem-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}`;

  const targetPath = resolveUniqueTargetPath(app, {
    campaignFolderName: params.campaignFolderName,
    category: params.category,
    baseName: params.newBaseName.trim() || fallbackBase,
    extension: ext,
    assetsRoot,
  });

  const targetFolder = targetPath.includes("/")
    ? targetPath.slice(0, targetPath.lastIndexOf("/"))
    : "";
  if (targetFolder) {
    await ensureFolderExists(app, targetFolder);
  }

  await app.vault.createBinary(targetPath, params.data);

  if (params.linkToEntityPath) {
    await linkImageToEntity(
      app,
      params.linkToEntityPath,
      targetPath,
      params.linkMode ?? "cover"
    );
  }

  const fileName = targetPath.includes("/")
    ? targetPath.slice(targetPath.lastIndexOf("/") + 1)
    : targetPath;

  return {
    newPath: targetPath,
    fileName,
    linkedEntityPath: params.linkToEntityPath,
  };
}

export interface ImportGrimoireCoverParams {
  data: ArrayBuffer;
  originalName?: string;
  mimeType?: string;
  kind: "character" | "campaign";
  slug: string;
  assetsRoot?: string;
}

export interface ImportGrimoireCoverResult {
  newPath: string;
  fileName: string;
}

/**
 * Imports a custom grimoire cover image directly into the organized covers folder:
 * - `assets/_capas/personagens/<slug>-capa.<ext>` for characters
 * - `assets/_capas/campanhas/<slug>-capa.<ext>` for campaigns
 */
export async function importGrimoireCoverImage(
  app: App,
  params: ImportGrimoireCoverParams
): Promise<ImportGrimoireCoverResult> {
  const assetsRoot = (params.assetsRoot ?? "assets").replace(/^\/+|\/+$/g, "");
  const subFolder = params.kind === "character" ? "personagens" : "campanhas";
  const targetFolder = `${assetsRoot}/_capas/${subFolder}`;

  const extFromName = params.originalName
    ? getImageExtension(params.originalName)
    : "";
  const ext = extFromName || getMimeExtension(params.mimeType) || "png";

  const safeSlug =
    sanitizeImageBaseName(params.slug)
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "") || "capa";

  await ensureFolderExists(app, targetFolder);

  let fileName = `${safeSlug}-capa.${ext}`;
  let targetPath = `${targetFolder}/${fileName}`;
  let suffix = 2;
  while (app.vault.getAbstractFileByPath(targetPath)) {
    fileName = `${safeSlug}-capa-${suffix}.${ext}`;
    targetPath = `${targetFolder}/${fileName}`;
    suffix += 1;
  }

  await app.vault.createBinary(targetPath, params.data);

  return {
    newPath: targetPath,
    fileName,
  };
}
