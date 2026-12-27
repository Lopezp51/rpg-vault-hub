import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { App } from "obsidian";
import { normalizeEntityName } from "../data/schema";
import type {
  AnyEntityRecord,
  CampaignRecord,
  EntityType,
  HubSettings,
  VaultIndex,
} from "../data/types";
import { resolveLanguage, t as translate, type TranslationKey } from "../i18n/index";
import { resolveVaultImageSrc } from "../services/vaultScanner";
import { BookReaderView } from "./BookReaderView";
import { CampaignWorkspace, type CampaignTab } from "./CampaignWorkspace";
import { CreateEntityModal } from "./CreateEntityModal";
import { EntityDetailPage } from "./EntityDetailPage";
import { GlobalCharactersView } from "./GlobalCharactersView";
import { HubProvider, type HubContextValue, type HubPluginApi } from "./HubContext";
import {
  IconCompass,
  IconLayoutColumns,
  IconRefresh,
  IconSettings,
  IconShield,
  IconSkull,
} from "./icons";
import { NotebookLmModal } from "./NotebookLmModal";
import { PartyAndMyCharacterView } from "./PartyAndMyCharacterView";
import { StorefrontView } from "./StorefrontView";
import { SupplementsView } from "./SupplementsView";

type GlobalTab = "storefront" | "characters" | "supplements";

export interface HubAppProps {
  app: App;
  plugin: HubPluginApi;
  index: VaultIndex;
  settings: HubSettings;
  obsidianLocale: string;
  initialAction?: {
    kind: "create" | "notebooklm";
    nonce: number;
  };
}

function detectDarkMode(): boolean {
  return document.body.classList.contains("theme-dark");
}

export const HubApp: React.FC<HubAppProps> = ({
  app,
  plugin,
  index,
  settings,
  obsidianLocale,
  initialAction,
}) => {
  const [globalTab, setGlobalTab] = useState<GlobalTab>("storefront");
  const [activeCampaignSlug, setActiveCampaignSlug] = useState<string | null>(
    null
  );
  const [campaignTab, setCampaignTab] = useState<CampaignTab>("book");
  const [initialSessionPath, setInitialSessionPath] = useState<string | undefined>(
    undefined
  );
  const [revealEmptySupplements, setRevealEmptySupplements] = useState(false);

  const [entityHistory, setEntityHistory] = useState<string[]>([]);
  const [createModalState, setCreateModalState] = useState<{
    open: boolean;
    defaultType?: EntityType;
  }>({ open: false });
  const [notebookLmOpen, setNotebookLmOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(detectDarkMode);
  const [refreshing, setRefreshing] = useState(false);

  // React to Obsidian Light/Dark theme toggles live
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(detectDarkMode());
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  // Respond to external command triggers (Create Entity / Export NotebookLM)
  useEffect(() => {
    if (!initialAction) return;
    if (initialAction.kind === "create") {
      setCreateModalState({ open: true });
    } else if (initialAction.kind === "notebooklm") {
      setNotebookLmOpen(true);
    }
  }, [initialAction]);

  const lang = useMemo(
    () => resolveLanguage(settings.language, obsidianLocale),
    [settings.language, obsidianLocale]
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(lang, key, params),
    [lang]
  );

  const activeCampaign: CampaignRecord | undefined = useMemo(() => {
    if (!activeCampaignSlug) return undefined;
    return index.campaigns.find((c) => c.slug === activeCampaignSlug);
  }, [activeCampaignSlug, index.campaigns]);

  const inspectedEntityPath =
    entityHistory.length > 0
      ? entityHistory[entityHistory.length - 1]
      : null;

  const inspectedEntity: AnyEntityRecord | undefined = useMemo(() => {
    if (!inspectedEntityPath) return undefined;
    return index.byPath[inspectedEntityPath];
  }, [inspectedEntityPath, index.byPath]);

  const previousEntityTitle: string | undefined = useMemo(() => {
    if (entityHistory.length < 2) return undefined;
    const prevPath = entityHistory[entityHistory.length - 2];
    return index.byPath[prevPath]?.title;
  }, [entityHistory, index.byPath]);

  const openNote = useCallback(
    async (path: string) => {
      await app.workspace.openLinkText(path, "", false);
    },
    [app]
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await plugin.refreshIndex();
    } finally {
      setRefreshing(false);
    }
  }, [plugin]);

  const updateSettings = useCallback(
    async (patch: Partial<HubSettings>) => {
      await plugin.saveSettings(patch);
    },
    [plugin]
  );

  const resolveImageSrc = useCallback(
    (imageRef: string | undefined, sourcePath: string) =>
      resolveVaultImageSrc(app, imageRef, sourcePath),
    [app]
  );

  const pushEntityPath = useCallback((path: string) => {
    setEntityHistory((prev) => {
      if (prev.length > 0 && prev[prev.length - 1] === path) return prev;
      return [...prev, path];
    });
  }, []);

  const openEntity = useCallback(
    (entity: AnyEntityRecord) => {
      pushEntityPath(entity.path);
    },
    [pushEntityPath]
  );

  const openEntityByPath = useCallback(
    (path: string): boolean => {
      if (index.byPath[path]) {
        pushEntityPath(path);
        return true;
      }
      return false;
    },
    [index.byPath, pushEntityPath]
  );

  const openEntityByName = useCallback(
    (name: string, campaignSlug?: string): boolean => {
      const norm = normalizeEntityName(name);
      if (!norm) return false;
      const candidates = index.byName[norm];
      if (!candidates || candidates.length === 0) return false;
      const targetSlug = campaignSlug ?? activeCampaignSlug ?? undefined;
      const preferred = targetSlug
        ? candidates.find((c) => c.campaignSlug === targetSlug) ?? candidates[0]
        : candidates[0];
      pushEntityPath(preferred.path);
      return true;
    },
    [index.byName, activeCampaignSlug, pushEntityPath]
  );

  const handleOpenCampaign = useCallback(
    (campaign: CampaignRecord, tab: CampaignTab = "book") => {
      setEntityHistory([]);
      setActiveCampaignSlug(campaign.slug);
      setCampaignTab(tab);
      setInitialSessionPath(undefined);
      void plugin.saveSettings({ lastActiveCampaignSlug: campaign.slug });
    },
    [plugin]
  );

  const handleContinueCampaign = useCallback(
    (campaign: CampaignRecord, sessionPath?: string) => {
      setEntityHistory([]);
      setActiveCampaignSlug(campaign.slug);
      setCampaignTab("book");
      setInitialSessionPath(sessionPath);
      void plugin.saveSettings({ lastActiveCampaignSlug: campaign.slug });
    },
    [plugin]
  );

  const contextValue: HubContextValue = useMemo(
    () => ({
      app,
      plugin,
      index,
      settings,
      lang,
      isDark,
      t,
      refresh,
      openNote,
      updateSettings,
      resolveImageSrc,
      openEntity,
      openEntityByPath,
      openEntityByName,
    }),
    [
      app,
      plugin,
      index,
      settings,
      lang,
      isDark,
      t,
      refresh,
      openNote,
      updateSettings,
      resolveImageSrc,
      openEntity,
      openEntityByPath,
      openEntityByName,
    ]
  );

  const hasModalOpen = createModalState.open || notebookLmOpen;
  const supplementsCount = index.monsters.length;
  const showSupplementsTab = supplementsCount > 0 || revealEmptySupplements;

  const detailBackLabel = useMemo(() => {
    if (activeCampaign) {
      return t(`tab.${campaignTab}`);
    }
    if (globalTab === "characters") return t("nav.characters");
    if (globalTab === "supplements") return t("nav.supplements");
    return t("nav.storefront");
  }, [activeCampaign, campaignTab, globalTab, t]);

  const rootClasses = [
    "rvh-root",
    settings.themePreset === "parchment" ? "rvh-theme-parchment" : "rvh-theme-native",
    isDark ? "rvh-dark" : "rvh-light",
    hasModalOpen ? "has-modal-open" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <HubProvider value={contextValue}>
      <div className={rootClasses}>
        {/* Level 1 Global Navigation Bar */}
        <header className="rvh-topbar">
          <div className="rvh-topbar-left">
            <button
              type="button"
              className="rvh-brand"
              onClick={() => {
                setEntityHistory([]);
                setActiveCampaignSlug(null);
                setGlobalTab("storefront");
              }}
            >
              <span className="rvh-brand-mark">
                <IconCompass size={16} />
              </span>
              <span className="rvh-brand-text">{t("app.name")}</span>
            </button>

            <nav className="rvh-global-nav" aria-label="Main">
              <button
                type="button"
                className={
                  !activeCampaign && globalTab === "storefront"
                    ? "rvh-nav-pill rvh-nav-pill--active"
                    : "rvh-nav-pill"
                }
                onClick={() => {
                  setEntityHistory([]);
                  setActiveCampaignSlug(null);
                  setGlobalTab("storefront");
                }}
              >
                <IconCompass size={14} />
                <span>{t("nav.storefront")}</span>
                <span className="rvh-nav-badge">{index.campaigns.length}</span>
              </button>

              <button
                type="button"
                className={
                  !activeCampaign && globalTab === "characters"
                    ? "rvh-nav-pill rvh-nav-pill--active"
                    : "rvh-nav-pill"
                }
                onClick={() => {
                  setEntityHistory([]);
                  setActiveCampaignSlug(null);
                  setGlobalTab("characters");
                }}
              >
                <IconShield size={14} />
                <span>{t("nav.characters")}</span>
                <span className="rvh-nav-badge">{index.pcs.length}</span>
              </button>

              {showSupplementsTab ? (
                <button
                  type="button"
                  className={
                    !activeCampaign && globalTab === "supplements"
                      ? "rvh-nav-pill rvh-nav-pill--active"
                      : "rvh-nav-pill"
                  }
                  onClick={() => {
                    setEntityHistory([]);
                    setActiveCampaignSlug(null);
                    setGlobalTab("supplements");
                  }}
                >
                  <IconSkull size={14} />
                  <span>{t("nav.supplements")}</span>
                  <span className="rvh-nav-badge">{supplementsCount}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="rvh-reveal-zero-pill"
                  onClick={() => {
                    setEntityHistory([]);
                    setRevealEmptySupplements(true);
                    setActiveCampaignSlug(null);
                    setGlobalTab("supplements");
                  }}
                  title={t("nav.supplements")}
                >
                  +0
                </button>
              )}
            </nav>
          </div>

          <div className="rvh-topbar-right">
            <button
              type="button"
              className="rvh-btn rvh-btn--ghost rvh-btn--sm rvh-tabletop-btn"
              onClick={() => void plugin.setupTabletopLayout()}
              title={t("command.setupTabletopLayout")}
            >
              <IconLayoutColumns size={14} />
              <span>{t("action.tabletopLayout")}</span>
            </button>
            <button
              type="button"
              className={
                refreshing ? "rvh-icon-btn rvh-spinning" : "rvh-icon-btn"
              }
              onClick={() => void refresh()}
              title={t("nav.refresh")}
              aria-label={t("nav.refresh")}
            >
              <IconRefresh size={15} />
            </button>
            <button
              type="button"
              className="rvh-icon-btn"
              onClick={() => plugin.openSettingsTab()}
              title={t("nav.openSettings")}
              aria-label={t("nav.openSettings")}
            >
              <IconSettings size={15} />
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="rvh-main">
          {inspectedEntity ? (
            <EntityDetailPage
              entity={inspectedEntity}
              campaignAccent={
                index.campaigns.find(
                  (c) => c.slug === inspectedEntity.campaignSlug
                )?.accent ?? activeCampaign?.accent
              }
              backLabel={detailBackLabel}
              previousTitle={previousEntityTitle}
              onBack={() =>
                setEntityHistory((prev) =>
                  prev.length > 1 ? prev.slice(0, -1) : []
                )
              }
              onBackToRoot={() => setEntityHistory([])}
            />
          ) : activeCampaign ? (
            <CampaignWorkspace
              campaign={activeCampaign}
              activeTab={campaignTab}
              initialSessionPath={initialSessionPath}
              onChangeTab={(nextTab) => {
                setEntityHistory([]);
                setCampaignTab(nextTab);
              }}
              onBackToStorefront={() => {
                setEntityHistory([]);
                setActiveCampaignSlug(null);
                setGlobalTab("storefront");
              }}
              onOpenCreate={(defaultType) =>
                setCreateModalState({ open: true, defaultType })
              }
              onOpenNotebookLm={() => setNotebookLmOpen(true)}
              renderBookReader={({
                campaign: camp,
                sessions,
                initialSessionPath: initPath,
                gmViewEnabled,
              }) => (
                <BookReaderView
                  campaign={camp}
                  sessions={sessions}
                  initialSessionPath={initPath}
                  gmViewEnabled={gmViewEnabled}
                  onOpenCreateSession={() =>
                    setCreateModalState({ open: true, defaultType: "session" })
                  }
                />
              )}
              renderPartyView={({ campaign: camp }) => (
                <PartyAndMyCharacterView
                  campaign={camp}
                  onOpenCreatePc={() =>
                    setCreateModalState({ open: true, defaultType: "pc" })
                  }
                />
              )}
            />
          ) : globalTab === "storefront" ? (
            <StorefrontView
              onOpenCampaign={(c, tab) => handleOpenCampaign(c, tab ?? "book")}
              onContinueCampaign={handleContinueCampaign}
              onCreateCampaign={() =>
                setCreateModalState({ open: true, defaultType: "campaign" })
              }
            />
          ) : globalTab === "characters" ? (
            <GlobalCharactersView />
          ) : (
            <SupplementsView
              onCreateMonster={() =>
                setCreateModalState({ open: true, defaultType: "monster" })
              }
            />
          )}
        </main>

        {/* Modals (Create & Export only; Entity Inspection is now inline!) */}
        {createModalState.open && (
          <CreateEntityModal
            campaign={activeCampaign}
            initialType={createModalState.defaultType}
            onClose={() => setCreateModalState({ open: false })}
          />
        )}

        {notebookLmOpen && (
          <NotebookLmModal
            initialCampaign={activeCampaign}
            onClose={() => setNotebookLmOpen(false)}
          />
        )}
      </div>
    </HubProvider>
  );
};
