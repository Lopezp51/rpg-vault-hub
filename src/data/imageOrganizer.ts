export type ImageCategoryId =
  | "npcs"
  | "pcs"
  | "locais"
  | "lore"
  | "itens"
  | "sessoes"
  | "criaturas"
  | "outros";

export interface ImageCategorySpec {
  id: ImageCategoryId;
  folder: string;
}

export const IMAGE_CATEGORIES: readonly ImageCategorySpec[] = [
  { id: "npcs", folder: "NPCs" },
  { id: "pcs", folder: "PCs" },
  { id: "locais", folder: "Locais" },
  { id: "lore", folder: "Lore" },
  { id: "itens", folder: "Itens" },
  { id: "sessoes", folder: "Sessoes" },
  { id: "criaturas", folder: "Criaturas" },
  { id: "outros", folder: "Outros" },
];

export const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "svg",
  "avif",
  "bmp",
]);

export function getImageExtension(filePath: string): string {
  const clean = filePath.split("?")[0] ?? filePath;
  const lastDot = clean.lastIndexOf(".");
  if (lastDot < 0) return "";
  return clean.slice(lastDot + 1).trim().toLowerCase();
}

export function isImageFilePath(filePath: string): boolean {
  const ext = getImageExtension(filePath);
  return ext.length > 0 && IMAGE_EXTENSIONS.has(ext);
}

export function sanitizeImageBaseName(name: string): string {
  const strippedExt = name.trim().replace(/\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i, "");
  const cleaned = strippedExt
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^\.+|\.+$/g, "")
    .trim();
  return cleaned || "imagem";
}

export function sanitizeFolderSegment(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^\.+|\.+$/g, "")
    .trim();
  return cleaned || "Geral";
}

export function getCategoryFolder(category: ImageCategoryId): string {
  const found = IMAGE_CATEGORIES.find((c) => c.id === category);
  return found ? found.folder : "Outros";
}

export function buildOrganizedImagePath(params: {
  campaignFolderName: string;
  category: ImageCategoryId;
  baseName: string;
  extension: string;
  assetsRoot?: string;
}): string {
  const root = (params.assetsRoot ?? "assets").replace(/^\/+|\/+$/g, "") || "assets";
  const campaignSeg = sanitizeFolderSegment(params.campaignFolderName);
  const categorySeg = getCategoryFolder(params.category);
  const safeBase = sanitizeImageBaseName(params.baseName);
  const safeExt = params.extension.replace(/^\.+/, "").trim().toLowerCase() || "png";
  return `${root}/${campaignSeg}/${categorySeg}/${safeBase}.${safeExt}`;
}

export function isLooseImagePath(
  filePath: string,
  assetsRoot = "assets"
): boolean {
  if (!isImageFilePath(filePath)) return false;
  const normalized = filePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const lower = normalized.toLowerCase();
  if (lower.startsWith(".obsidian/") || lower.startsWith(".trash/")) {
    return false;
  }
  const cleanRoot = assetsRoot.replace(/^\/+|\/+$/g, "").toLowerCase();
  if (cleanRoot && (lower === cleanRoot || lower.startsWith(`${cleanRoot}/`))) {
    return false;
  }
  return true;
}

export interface ImageCandidateInput {
  path: string;
  mtime: number;
}

export function getMimeExtension(mimeType: string | undefined): string {
  if (!mimeType) return "png";
  const lower = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  switch (lower) {
    case "image/jpeg":
    case "image/jpg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    case "image/svg+xml":
      return "svg";
    case "image/avif":
      return "avif";
    case "image/bmp":
      return "bmp";
    case "image/png":
    default:
      return "png";
  }
}

export function getRecentImages<T extends ImageCandidateInput>(
  files: readonly T[],
  limit = 10
): T[] {
  const safeLimit = Math.max(1, Math.floor(limit));
  return files
    .filter((file) => {
      if (!isImageFilePath(file.path)) return false;
      const lower = file.path.replace(/\\/g, "/").toLowerCase();
      return !lower.startsWith(".obsidian/") && !lower.startsWith(".trash/");
    })
    .sort((a, b) => b.mtime - a.mtime || a.path.localeCompare(b.path))
    .slice(0, safeLimit);
}

export function filterCandidateImages<T extends ImageCandidateInput>(
  files: readonly T[],
  includeOrganized: boolean,
  assetsRoot = "assets"
): T[] {
  const filtered = files.filter((file) => {
    if (!isImageFilePath(file.path)) return false;
    const lower = file.path.replace(/\\/g, "/").toLowerCase();
    if (lower.startsWith(".obsidian/") || lower.startsWith(".trash/")) {
      return false;
    }
    if (includeOrganized) return true;
    return isLooseImagePath(file.path, assetsRoot);
  });

  return [...filtered].sort((a, b) => {
    const aLoose = isLooseImagePath(a.path, assetsRoot) ? 1 : 0;
    const bLoose = isLooseImagePath(b.path, assetsRoot) ? 1 : 0;
    if (aLoose !== bLoose) return bLoose - aLoose;
    return b.mtime - a.mtime || a.path.localeCompare(b.path);
  });
}
