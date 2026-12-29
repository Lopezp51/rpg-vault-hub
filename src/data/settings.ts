import type {
  BookViewMode,
  HubSettings,
  NotebookLmFormat,
  ThemePreset,
  ViewMode,
} from "./types";
import type { LanguageSetting } from "../i18n/index";

export const DEFAULT_SETTINGS: HubSettings = {
  language: "auto",
  themePreset: "parchment",
  dynamicCampaignTheme: true,
  openOnStartup: false,
  campaignsFolder: "Campanhas",
  supplementsFolder: "Suplementos",
  viewMode: "poster",
  bookViewMode: "editorial",
  grimoireFontScale: 1,
  cardWidth: 210,
  enableSheetSidecarRead: true,
  sheetDataFolder: "D&D Character Sheet/Character Data",
  notebookLmExportFolder: "_exports/notebooklm",
  notebookLmSessionBatchSize: 10,
  notebookLmFormat: "md",
  settingsLayout: "tabs",
  lastActiveCampaignSlug: undefined,
};

function isLanguage(value: unknown): value is LanguageSetting {
  return value === "auto" || value === "pt-BR" || value === "en";
}

function isThemePreset(value: unknown): value is ThemePreset {
  return value === "parchment" || value === "native";
}

function isViewMode(value: unknown): value is ViewMode {
  return value === "poster" || value === "cards" || value === "list";
}

function isBookViewMode(value: unknown): value is BookViewMode {
  return value === "editorial" || value === "grimoire";
}

function isNotebookLmFormat(value: unknown): value is NotebookLmFormat {
  return value === "md" || value === "txt";
}

function cleanFolder(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().replace(/^\/+|\/+$/g, "");
  return trimmed.length > 0 ? trimmed : fallback;
}

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function clampFloat(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
}

export function normalizeSettings(raw: unknown): HubSettings {
  const input =
    raw && typeof raw === "object"
      ? (raw as Record<string, unknown>)
      : ({} as Record<string, unknown>);

  return {
    language: isLanguage(input.language)
      ? input.language
      : DEFAULT_SETTINGS.language,
    themePreset: isThemePreset(input.themePreset)
      ? input.themePreset
      : DEFAULT_SETTINGS.themePreset,
    dynamicCampaignTheme:
      typeof input.dynamicCampaignTheme === "boolean"
        ? input.dynamicCampaignTheme
        : DEFAULT_SETTINGS.dynamicCampaignTheme,
    openOnStartup:
      typeof input.openOnStartup === "boolean"
        ? input.openOnStartup
        : DEFAULT_SETTINGS.openOnStartup,
    campaignsFolder: cleanFolder(
      input.campaignsFolder,
      DEFAULT_SETTINGS.campaignsFolder
    ),
    supplementsFolder: cleanFolder(
      input.supplementsFolder,
      DEFAULT_SETTINGS.supplementsFolder
    ),
    viewMode: isViewMode(input.viewMode)
      ? input.viewMode
      : DEFAULT_SETTINGS.viewMode,
    bookViewMode: isBookViewMode(input.bookViewMode)
      ? input.bookViewMode
      : DEFAULT_SETTINGS.bookViewMode,
    grimoireFontScale: clampFloat(
      input.grimoireFontScale,
      0.85,
      1.35,
      DEFAULT_SETTINGS.grimoireFontScale
    ),
    cardWidth: clampNumber(input.cardWidth, 150, 320, DEFAULT_SETTINGS.cardWidth),
    enableSheetSidecarRead:
      typeof input.enableSheetSidecarRead === "boolean"
        ? input.enableSheetSidecarRead
        : DEFAULT_SETTINGS.enableSheetSidecarRead,
    sheetDataFolder: cleanFolder(
      input.sheetDataFolder,
      DEFAULT_SETTINGS.sheetDataFolder
    ),
    notebookLmExportFolder: cleanFolder(
      input.notebookLmExportFolder,
      DEFAULT_SETTINGS.notebookLmExportFolder
    ),
    notebookLmSessionBatchSize: clampNumber(
      input.notebookLmSessionBatchSize,
      1,
      50,
      DEFAULT_SETTINGS.notebookLmSessionBatchSize
    ),
    notebookLmFormat: isNotebookLmFormat(input.notebookLmFormat)
      ? input.notebookLmFormat
      : DEFAULT_SETTINGS.notebookLmFormat,
    settingsLayout:
      input.settingsLayout === "list" || input.settingsLayout === "tabs"
        ? input.settingsLayout
        : DEFAULT_SETTINGS.settingsLayout,
    lastActiveCampaignSlug:
      typeof input.lastActiveCampaignSlug === "string" &&
      input.lastActiveCampaignSlug.trim().length > 0
        ? input.lastActiveCampaignSlug.trim()
        : undefined,
  };
}
