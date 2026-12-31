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
  | "crossandra"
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

export type ItemRarity =
  | "common"
  | "uncommon"
  | "rare"
  | "very-rare"
  | "legendary"
  | "artifact";

export type InventoryItemCategory =
  | "weapon"
  | "armor"
  | "shield"
  | "consumable"
  | "magic"
  | "treasure"
  | "gear"
  | "quest";

export type InventoryItemOrigin = "compendium" | "campaign" | "quick";

export type WeightUnit = "lb" | "kg";

export interface CurrencyPouch {
  pl: number;
  po: number;
  pp: number;
  pc: number;
}

export interface InventoryContainer {
  id: string;
  name: string;
  kind: "backpack" | "mount" | "bag-of-holding" | "stash";
  capacity?: number;
  countsTowardCarry: boolean;
}

export interface BackpackItemEntry {
  id: string;
  /** Optional vault path to a Compendium (`Suplementos/Itens/`) or Campaign (`Itens/`) note */
  ref?: string;
  name: string;
  category: InventoryItemCategory;
  rarity: ItemRarity;
  quantity: number;
  weight: number;
  value?: string;
  stat?: string;
  attackBonus?: string;
  damageType?: string;
  slot?: string;
  equipped: boolean;
  requiresAttunement?: boolean;
  attuned?: boolean;
  isQuestRelic?: boolean;
  chargesMax?: number;
  chargesUsed?: number;
  chargesReset?: "short" | "long" | "dawn" | "manual";
  containerId: string;
  image?: string;
  flavor?: string;
  description?: string;
}

export interface CharacterBackpackState {
  weightUnit: WeightUnit;
  carryCapacity: number;
  attunementMax: number;
  currency: CurrencyPouch;
  containers: InventoryContainer[];
  items: BackpackItemEntry[];
}

export interface ResolvedInventoryItem extends BackpackItemEntry {
  origin: InventoryItemOrigin;
  notePath?: string;
  /** True when auto-linked via `holder` on a campaign Item note without explicit override */
  autoLinked?: boolean;
}

export type ThemePreset = "parchment" | "native";

export type SheetPortraitStyle = "banner" | "compact";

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
  kind: "quotes" | "reminders" | "excalidraw" | "sheet" | "notes";
  mtime: number;
}

export type CharacterBookChapterKind = "prologue" | "tale" | "chapter";

export interface CharacterBookChapter {
  path: string;
  fileName: string;
  title: string;
  kind: CharacterBookChapterKind;
  order?: number;
  date?: string;
  act?: string;
  subtitle?: string;
  gmOnly?: boolean;
  spoiler?: boolean;
  wordCount: number;
  mtime: number;
}

export type Dnd5eAbilityKey = "str" | "dex" | "con" | "int" | "wis" | "cha";

export interface Dnd5eAbilityScore {
  score: number;
  mod: number;
}

export interface Dnd5eSavingThrow {
  mod: number;
  proficient: boolean;
}

export type Dnd5eProficiencyLevel = "none" | "half" | "proficient" | "expertise";

export interface Dnd5eSkillSummary {
  id: string;
  name: string;
  ability: Dnd5eAbilityKey;
  mod: number;
  level: Dnd5eProficiencyLevel;
}

export interface Dnd5eAttackSummary {
  name: string;
  attackBonus?: string;
  damage?: string;
  kind?: string;
}

export interface Dnd5eSpellSlotSummary {
  level: number;
  current: number;
  max: number;
  kind?: string;
}

export interface Dnd5eSpellSummary {
  name: string;
  level: number;
  prepared?: boolean;
  concentration?: boolean;
  ritual?: boolean;
}

export interface Dnd5eSpellcastingSummary {
  ability?: Dnd5eAbilityKey;
  spellSaveDc?: number;
  spellAttackBonus?: number;
  slotPools: Dnd5eSpellSlotSummary[];
  spells: Dnd5eSpellSummary[];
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
  proficiencyBonus?: number;
  initiative?: number;
  speed?: number;
  speeds?: Record<string, number>;
  senses?: string[];
  inspiration?: boolean;
  exhaustion?: number;
  conditions?: string[];
  deathSaves?: { successes: number; failures: number };
  abilities?: Partial<Record<Dnd5eAbilityKey, Dnd5eAbilityScore>>;
  savingThrows?: Partial<Record<Dnd5eAbilityKey, Dnd5eSavingThrow>>;
  skills?: Dnd5eSkillSummary[];
  attacks?: Dnd5eAttackSummary[];
  spellcasting?: Dnd5eSpellcastingSummary;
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
  sheetNoteRef?: string;
  sheetNotePath?: string;
  backpackNotePath?: string;
  characterSheet?: string;
  characterId?: string;
  sheetSummary?: Dnd5eSheetSummary;
  combat?: CharacterCombatState;
  trackers?: ResourceTracker[];
  satelliteNotes: SatelliteNote[];
  bookChapters: CharacterBookChapter[];
  grimoire?: GrimoireConfig;
  chronicleGrimoire?: GrimoireConfig;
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
  weight?: number;
  weightUnit?: WeightUnit;
  value?: string;
  stat?: string;
  attackBonus?: string;
  damageType?: string;
  slot?: string;
  attunement?: boolean;
  charges?: number;
  chargesReset?: "short" | "long" | "dawn" | "manual";
  isGlobal?: boolean;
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
  pinnedChronicleTarget?: string;
  pinnedChronicleSlug?: string;
  pinnedSheetPcPath?: string;
  sheetPortraitStyle: SheetPortraitStyle;
  weightUnit: WeightUnit;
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
