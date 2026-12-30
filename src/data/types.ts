import type { LanguageSetting } from "../i18n/index";
import type {
  CharacterCombatState,
  ResourceTracker,
} from "./characterTrackers";

export type EntityType =
  | "campaign"
  | "session"
  | "npc"
  | "pc"
  | "location"
  | "lore"
  | "item"
  | "monster";

export type CampaignRole = "player" | "gm";

export type CampaignStatus = "active" | "paused" | "completed" | "planned";

export type NpcStatus = "alive" | "dead" | "unknown" | "deity" | "missing";

export type LocationType =
  | "region"
  | "city"
  | "building"
  | "dungeon"
  | "landmark";

export type ViewMode = "poster" | "cards" | "list";

export type BookViewMode = "editorial" | "grimoire";

export type GrimoireBookMode = "notebook" | "chronicle";

export type GrimoirePaperStyle = "aged" | "parchment" | "nocturne";

export type GrimoireCornerStyle = "gold" | "bronze" | "silver" | "none";

export type GrimoireClaspStyle = "leather-buckle" | "brass-lock" | "ribbon" | "none";

export type GrimoireEmblem =
  | "sun"
  | "moon"
  | "sword"
  | "crossed-swords"
  | "axe"
  | "dagger"
  | "shield"
  | "helm"
  | "chalice"
  | "wings"
  | "paw"
  | "key"
  | "hand"
  | "flame"
  | "lightning"
  | "snowflake"
  | "rune"
  | "star"
  | "eye"
  | "crystal"
  | "potion"
  | "kanohi-hau"
  | "owl"
  | "dragon"
  | "skull"
  | "feather"
  | "d20"
  | "crown"
  | "compass"
  | "book";

export interface GrimoireConfig {
  coverColor: string;
  cornerStyle: GrimoireCornerStyle;
  claspStyle: GrimoireClaspStyle;
  emblem: GrimoireEmblem;
  paperStyle: GrimoirePaperStyle;
  coverImage?: string;
  coverImageShowText?: boolean;
  coverImageShowSpine?: boolean;
  coverImageShowFittings?: boolean;
}

export type ThemePreset = "parchment" | "native";

export type NotebookLmFormat = "md" | "txt";

export type NotebookLmProfile = "player" | "gm";

export type SessionLayerMode = "all" | "summary" | "notes" | "full";

export interface BaseEntityRecord {
  id: string;
  path: string;
  fileName: string;
  folder: string;
  type: EntityType;
  title: string;
  campaign: string;
  campaignSlug: string;
  cover?: string;
  gallery: string[];
  gmOnly: boolean;
  spoiler?: boolean;
  tags: string[];
  mtime: number;
  bodyExcerpt: string;
  rawBody: string;
  wikilinks: string[];
  extraFrontmatterKeys: string[];
}

export interface CampaignRecord extends BaseEntityRecord {
  type: "campaign";
  slug: string;
  system: string;
  role: CampaignRole;
  status: CampaignStatus;
  setting: string;
  accent?: string;
  started?: string;
  folderPath: string;
  grimoire?: GrimoireConfig;
}

export interface SessionRecord extends BaseEntityRecord {
  type: "session";
  number: number;
  act?: string;
  chapter?: string;
  date?: string;
  locations: string[];
  playlist?: string;
  map?: string;
}

export interface NpcRecord extends BaseEntityRecord {
  type: "npc";
  status: NpcStatus;
  location?: string;
  factions: string[];
  role?: string;
}

export interface SatelliteNote {
  path: string;
  fileName: string;
  title: string;
  kind: "quotes" | "reminders" | "excalidraw" | "notes";
  mtime: number;
}

export interface Dnd5eAbilityScore {
  score: number;
  mod: number;
}

export interface Dnd5eSheetSummary {
  characterId: string;
  name?: string;
  level?: number;
  classSummary?: string;
  edition?: string;
  status?: string;
  hpCurrent?: number;
  hpMax?: number;
  hpTemp?: number;
  ac?: number;
  race?: string;
  background?: string;
  abilities?: Partial<
    Record<"str" | "dex" | "con" | "int" | "wis" | "cha", Dnd5eAbilityScore>
  >;
  source: "frontmatter" | "sidecar";
}

export interface PcRecord extends BaseEntityRecord {
  type: "pc";
  player?: string;
  className?: string;
  level?: number;
  status: NpcStatus;
  factions: string[];
  isMine: boolean;
  stats?: Record<string, string | number>;
  characterSheet?: string;
  characterId?: string;
  sheetSummary?: Dnd5eSheetSummary;
  combat?: CharacterCombatState;
  trackers?: ResourceTracker[];
  satelliteNotes: SatelliteNote[];
  grimoire?: GrimoireConfig;
}

export interface LocationRecord extends BaseEntityRecord {
  type: "location";
  locationType: LocationType;
  parent?: string;
  map?: string;
}

export interface LoreRecord extends BaseEntityRecord {
  type: "lore";
  category?: string;
  related: string[];
}

export interface ItemRecord extends BaseEntityRecord {
  type: "item";
  holder?: string;
  rarity?: string;
  category?: string;
}

export interface MonsterRecord extends BaseEntityRecord {
  type: "monster";
  system?: string;
  creatureType?: string;
  cr?: string;
  campaigns: string[];
}

export type AnyEntityRecord =
  | CampaignRecord
  | SessionRecord
  | NpcRecord
  | PcRecord
  | LocationRecord
  | LoreRecord
  | ItemRecord
  | MonsterRecord;

export interface EntityReference {
  path: string;
  title: string;
  type: EntityType;
  subtitle?: string;
  cover?: string;
  gmOnly?: boolean;
}

export interface BacklinkSummary {
  residents: EntityReference[];
  subLocations: EntityReference[];
  members: EntityReference[];
  items: EntityReference[];
  sessions: EntityReference[];
  related: EntityReference[];
}

export interface VaultIndex {
  campaigns: CampaignRecord[];
  sessions: SessionRecord[];
  npcs: NpcRecord[];
  pcs: PcRecord[];
  locations: LocationRecord[];
  lore: LoreRecord[];
  items: ItemRecord[];
  monsters: MonsterRecord[];
  byPath: Record<string, AnyEntityRecord>;
  byName: Record<string, AnyEntityRecord[]>;
  backlinksByPath: Record<string, BacklinkSummary>;
  indexedAt: number;
}

export interface HubSettings {
  language: LanguageSetting;
  themePreset: ThemePreset;
  dynamicCampaignTheme: boolean;
  openOnStartup: boolean;
  campaignsFolder: string;
  supplementsFolder: string;
  viewMode: ViewMode;
  bookViewMode: BookViewMode;
  grimoireFontScale: number;
  cardWidth: number;
  enableSheetSidecarRead: boolean;
  sheetDataFolder: string;
  notebookLmExportFolder: string;
  notebookLmSessionBatchSize: number;
  notebookLmFormat: NotebookLmFormat;
  settingsLayout: "tabs" | "list";
  lastActiveCampaignSlug?: string;
  pinnedNotebookTarget?: string;
  pinnedChronicleSlug?: string;
}

export interface DemoSpec {
  rootFolders: string[];
  sidecarFiles: string[];
  assetFolder: string;
  campaigns: {
    slug: string;
    title: string;
    role: CampaignRole;
    folder: string;
  }[];
}
