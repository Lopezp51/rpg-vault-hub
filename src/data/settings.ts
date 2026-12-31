import type {
  BookViewMode,
  CampaignRecord,
  HubSettings,
  NotebookLmFormat,
  PcRecord,
  SheetPortraitStyle,
  ThemePreset,
  VaultIndex,
  ViewMode,
  WeightUnit,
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
  pinnedNotebookTarget: undefined,
  pinnedChronicleTarget: undefined,
  pinnedChronicleSlug: undefined,
  pinnedSheetPcPath: undefined,
  sheetPortraitStyle: "compact",
  weightUnit: "lb",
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

function isSheetPortraitStyle(value: unknown): value is SheetPortraitStyle {
  return value === "banner" || value === "compact";
}

function isWeightUnit(value: unknown): value is WeightUnit {
  return value === "lb" || value === "kg";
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
    pinnedNotebookTarget:
      typeof input.pinnedNotebookTarget === "string" &&
      input.pinnedNotebookTarget.trim().length > 0
        ? input.pinnedNotebookTarget.trim()
        : undefined,
    pinnedChronicleTarget:
      typeof input.pinnedChronicleTarget === "string" &&
      input.pinnedChronicleTarget.trim().length > 0
        ? input.pinnedChronicleTarget.trim()
        : undefined,
    pinnedChronicleSlug:
      typeof input.pinnedChronicleSlug === "string" &&
      input.pinnedChronicleSlug.trim().length > 0
        ? input.pinnedChronicleSlug.trim()
        : undefined,
    pinnedSheetPcPath:
      typeof input.pinnedSheetPcPath === "string" &&
      input.pinnedSheetPcPath.trim().length > 0
        ? input.pinnedSheetPcPath.trim()
        : undefined,
    sheetPortraitStyle: isSheetPortraitStyle(input.sheetPortraitStyle)
      ? input.sheetPortraitStyle
      : DEFAULT_SETTINGS.sheetPortraitStyle,
    weightUnit: isWeightUnit(input.weightUnit)
      ? input.weightUnit
      : DEFAULT_SETTINGS.weightUnit,
  };
}

export interface DefaultBookTarget {
  readonly campaignSlug?: string;
  readonly pcPath?: string;
}

/**
 * Resolves the active default campaign for RPG Vault, Quick Actions, and Chronicle.
 */
export function resolveDefaultActiveCampaign(
  campaigns: readonly CampaignRecord[],
  lastActiveCampaignSlug?: string
): CampaignRecord | undefined {
  if (campaigns.length === 0) return undefined;
  if (lastActiveCampaignSlug) {
    const exact = campaigns.find((c) => c.slug === lastActiveCampaignSlug);
    if (exact) return exact;
  }
  return campaigns.find((c) => c.status === "active") ?? campaigns[0];
}

export function formatNotebookPinKey(target: DefaultBookTarget): string {
  if (target.pcPath) return `pc:${target.pcPath}`;
  if (target.campaignSlug) return `campaign:${target.campaignSlug}`;
  return "shelf";
}

/**
 * Resolves which notebook (character journal or campaign grimoire) should open
 * automatically in the Cadernos tab. Returns `undefined` when pinned to `"shelf"`.
 */
export function resolveDefaultNotebookTarget(
  index: Pick<VaultIndex, "campaigns" | "pcs">,
  settings: Pick<HubSettings, "lastActiveCampaignSlug" | "pinnedNotebookTarget">
): DefaultBookTarget | undefined {
  const pinned = settings.pinnedNotebookTarget;
  if (pinned === "shelf") return undefined;

  if (pinned?.startsWith("pc:")) {
    const pcPath = pinned.slice(3);
    const match = index.pcs.find((p) => p.path === pcPath);
    if (match) {
      return {
        pcPath: match.path,
        campaignSlug: match.campaignSlug || undefined,
      };
    }
  } else if (pinned?.startsWith("campaign:")) {
    const slug = pinned.slice(9);
    const match = index.campaigns.find((c) => c.slug === slug);
    if (match) {
      return { campaignSlug: match.slug };
    }
  }

  // Auto-default: follow active campaign's `isMine` character first, then any `isMine`, then active campaign.
  const activeCampaign = resolveDefaultActiveCampaign(
    index.campaigns,
    settings.lastActiveCampaignSlug
  );
  if (activeCampaign) {
    const campaignMine = index.pcs.find(
      (p) => p.isMine && p.campaignSlug === activeCampaign.slug
    );
    if (campaignMine) {
      return {
        pcPath: campaignMine.path,
        campaignSlug: activeCampaign.slug,
      };
    }
  }
  const anyMine = index.pcs.find((p) => p.isMine);
  if (anyMine) {
    return {
      pcPath: anyMine.path,
      campaignSlug: anyMine.campaignSlug || undefined,
    };
  }
  if (activeCampaign) {
    return { campaignSlug: activeCampaign.slug };
  }
  return undefined;
}

/**
 * Resolves which campaign chronicle or character literary book should open
 * automatically in the Crônica tab. Returns `undefined` when pinned to `"shelf"`.
 */
export function resolveDefaultChronicleTarget(
  index: Pick<VaultIndex, "campaigns"> & Partial<Pick<VaultIndex, "pcs">>,
  settings: Pick<
    HubSettings,
    "lastActiveCampaignSlug" | "pinnedChronicleTarget" | "pinnedChronicleSlug"
  >
): DefaultBookTarget | undefined {
  const pinnedTarget = settings.pinnedChronicleTarget;
  if (pinnedTarget === "shelf") return undefined;

  if (pinnedTarget?.startsWith("pc:")) {
    const pcPath = pinnedTarget.slice(3);
    const match = (index.pcs ?? []).find((p) => p.path === pcPath);
    if (match) {
      return {
        pcPath: match.path,
        campaignSlug: match.campaignSlug || undefined,
      };
    }
  } else if (pinnedTarget?.startsWith("campaign:")) {
    const slug = pinnedTarget.slice(9);
    const match = index.campaigns.find((c) => c.slug === slug);
    if (match) return { campaignSlug: match.slug };
  }

  const pinnedLegacy = settings.pinnedChronicleSlug;
  if (pinnedLegacy === "shelf") return undefined;

  if (pinnedLegacy) {
    const match = index.campaigns.find((c) => c.slug === pinnedLegacy);
    if (match) return { campaignSlug: match.slug };
  }

  const activeCampaign = resolveDefaultActiveCampaign(
    index.campaigns,
    settings.lastActiveCampaignSlug
  );
  return activeCampaign ? { campaignSlug: activeCampaign.slug } : undefined;
}

/**
 * Resolves the default `isMine` character to open in the Character Sheets view.
 * Priority: pinnedSheetPcPath -> active campaign `isMine` PC -> first `isMine` PC.
 */
export function resolveDefaultSheetPc(
  index: Pick<VaultIndex, "campaigns" | "pcs">,
  settings: Pick<HubSettings, "lastActiveCampaignSlug" | "pinnedSheetPcPath">
): PcRecord | undefined {
  const minePcs = index.pcs.filter((p) => p.isMine);
  if (minePcs.length === 0) return undefined;

  if (settings.pinnedSheetPcPath) {
    const pinned = minePcs.find((p) => p.path === settings.pinnedSheetPcPath);
    if (pinned) return pinned;
  }

  const activeCampaign = resolveDefaultActiveCampaign(
    index.campaigns,
    settings.lastActiveCampaignSlug
  );
  if (activeCampaign) {
    const campaignMine = minePcs.find(
      (p) => p.campaignSlug === activeCampaign.slug
    );
    if (campaignMine) return campaignMine;
  }

  return [...minePcs].sort((a, b) => a.title.localeCompare(b.title))[0];
}
