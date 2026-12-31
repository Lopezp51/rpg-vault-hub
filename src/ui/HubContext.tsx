import React, { createContext, useContext } from "react";
import type { App } from "obsidian";
import type {
  AnyEntityRecord,
  EntityType,
  HubSettings,
  VaultIndex,
} from "../data/types";
import type { ResolvedLanguage, TranslationKey } from "../i18n/index";

export interface BookViewTarget {
  campaignSlug?: string;
  pcPath?: string;
  sessionPath?: string;
  pageAnchor?: string;
}

export type HubViewAction =
  | "create"
  | "notebooklm"
  | "open-hub"
  | "open-notebooks"
  | "open-chronicle"
  | "open-sheets"
  | "navigate-back"
  | "navigate-forward";

export interface HubPluginApi {
  settings: HubSettings;
  index: VaultIndex;
  refreshIndex: () => Promise<VaultIndex>;
  saveSettings: (patch: Partial<HubSettings>) => Promise<void>;
  openSettingsTab: () => void;
  generateDemo: () => Promise<number>;
  removeDemo: () => Promise<number>;
  setupTabletopLayout: () => Promise<void>;
  activateHubView: (action?: HubViewAction) => Promise<void>;
  activateNotebooksView: (target?: BookViewTarget) => Promise<void>;
  activateChronicleView: (target?: BookViewTarget) => Promise<void>;
  activateSheetsView: (pcPath?: string) => Promise<void>;
  openNotebookSplitForPc: (pcPath: string, campaignSlug?: string) => Promise<void>;
  activateCharacterPane: (pcPath?: string) => Promise<void>;
  activateQuickActionsPane: () => Promise<void>;
  openCreateEntityModal: (defaultType?: EntityType, campaignSlug?: string) => void;
  openImageOrganizerModal: (campaignSlug?: string) => void;
  openNotebookLmModal: (campaignSlug?: string) => void;
  openBackpackModal: (pcPath?: string) => void;
  notifyTtrpgStateChanged: (sheetPath: string, sourceId: string) => void;
  subscribeTtrpgState: (
    listener: (sheetPath: string, sourceId: string) => void
  ) => () => void;
}

export interface HubContextValue {
  app: App;
  plugin: HubPluginApi;
  index: VaultIndex;
  settings: HubSettings;
  lang: ResolvedLanguage;
  isDark: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  refresh: () => Promise<void>;
  openNote: (path: string) => Promise<void>;
  updateSettings: (patch: Partial<HubSettings>) => Promise<void>;
  resolveImageSrc: (imageRef: string | undefined, sourcePath: string) => string | undefined;
  openEntity: (entity: AnyEntityRecord) => void;
  openEntityByPath: (path: string) => boolean;
  openEntityByName: (name: string, campaignSlug?: string) => boolean;
}

const HubContext = createContext<HubContextValue | null>(null);

export const HubProvider: React.FC<{
  value: HubContextValue;
  children: React.ReactNode;
}> = ({ value, children }) => {
  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
};

export function useHub(): HubContextValue {
  const ctx = useContext(HubContext);
  if (!ctx) {
    throw new Error("useHub must be used within a HubProvider");
  }
  return ctx;
}
