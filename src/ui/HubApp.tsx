import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { App } from "obsidian";
import {
  areHubRoutesEqual,
  canGoBack,
  canGoForward,
  createHistory,
  currentEntry,
  goBack,
  goForward,
  INITIAL_HUB_ROUTE,
  pushHistory,
  replaceCurrentEntry,
  type HubCampaignTab,
  type HubGlobalTab,
  type HubRoute,
  type NavigationHistory,
} from "../data/navigationHistory";
import { normalizeEntityName } from "../data/schema";
import { resolveDefaultActiveCampaign } from "../data/settings";
import type {
  AnyEntityRecord,
  CampaignRecord,
  EntityType,
  HubSettings,
  PcRecord,
  VaultIndex,
} from "../data/types";
import { resolveLanguage, t as translate, type TranslationKey } from "../i18n/index";
import { resolveVaultImageSrc } from "../services/vaultScanner";
import { BookReaderView } from "./BookReaderView";
import { BookShelfView } from "./BookShelfView";
import { CampaignWorkspace } from "./CampaignWorkspace";
import { CreateEntityModal } from "./CreateEntityModal";
import { EntityDetailPage } from "./EntityDetailPage";
import { GlobalCharactersView } from "./GlobalCharactersView";
import { GrimoireBookView } from "./GrimoireBookView";
import {
  HubProvider,
  type HubContextValue,
  type HubPluginApi,
  type HubViewAction,
} from "./HubContext";
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconChevronDown,
  IconCompass,
  IconLayoutColumns,
  IconPlus,
  IconRefresh,
  IconSettings,
  IconShield,
  IconSkull,
} from "./icons";
import { NotebookLmModal } from "./NotebookLmModal";
import { PartyAndMyCharacterView } from "./PartyAndMyCharacterView";
import { StorefrontView } from "./StorefrontView";
import { SupplementsView } from "./SupplementsView";

export interface HubAppProps {
  app: App;
  plugin: HubPluginApi;
  index: VaultIndex;
  settings: HubSettings;
  obsidianLocale: string;
  initialAction?: {
    kind: HubViewAction;
    nonce: number;
  };
}

function detectDarkMode(): boolean {
  return document.body.classList.contains("theme-dark");
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

export const HubApp: React.FC<HubAppProps> = ({
  app,
  plugin,
  index,
  settings,
  obsidianLocale,
  initialAction,
}) => {
  const [history, setHistory] = useState<NavigationHistory<HubRoute>>(() =>
    createHistory(INITIAL_HUB_ROUTE)
  );
  const [routeSyncNonce, setRouteSyncNonce] = useState(0);
  const [revealEmptySupplements, setRevealEmptySupplements] = useState(false);

  const [createModalState, setCreateModalState] = useState<{
    open: boolean;
    defaultType?: EntityType;
  }>({ open: false });
  const [notebookLmOpen, setNotebookLmOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(detectDarkMode);
  const [refreshing, setRefreshing] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const lastActionNonceRef = useRef<number>(0);
  const didAutoOpenCampaignRef = useRef<boolean>(false);
  const prevSettingsCampaignRef = useRef<string | undefined>(
    settings.lastActiveCampaignSlug
  );

  const defaultActiveCampaign = useMemo(
    () =>
      resolveDefaultActiveCampaign(
        index.campaigns,
        settings.lastActiveCampaignSlug
      ),
    [index.campaigns, settings.lastActiveCampaignSlug]
  );

  const route = currentEntry(history);
  const hasBack = canGoBack(history);
  const hasForward = canGoForward(history);

  const navigate = useCallback(
    (next: HubRoute, options?: { syncBook?: boolean }) => {
      setHistory((prev) => pushHistory(prev, next, areHubRoutesEqual));
      if (options?.syncBook) {
        setRouteSyncNonce((n) => n + 1);
      }
    },
    []
  );

  const handleGoBack = useCallback(() => {
    setHistory((prev) => {
      const res = goBack(prev);
      if (res.changed) {
        setRouteSyncNonce((n) => n + 1);
      }
      return res.history;
    });
  }, []);

  const handleGoForward = useCallback(() => {
    setHistory((prev) => {
      const res = goForward(prev);
      if (res.changed) {
        setRouteSyncNonce((n) => n + 1);
      }
      return res.history;
    });
  }, []);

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

  // Auto-open the active default campaign on initial vault load (0 clicks!)
  useEffect(() => {
    if (didAutoOpenCampaignRef.current) return;
    if (index.indexedAt === 0) return;
    didAutoOpenCampaignRef.current = true;

    if (
      defaultActiveCampaign &&
      route.mode === "hub" &&
      route.kind === "global" &&
      route.globalTab === "storefront" &&
      !route.entityPath
    ) {
      setHistory((prev) =>
        replaceCurrentEntry(prev, {
          mode: "hub",
          kind: "campaign",
          campaignSlug: defaultActiveCampaign.slug,
          campaignTab: "book",
        })
      );
    }
  }, [index.indexedAt, defaultActiveCampaign, route]);

  // Keep RPG Vault synced when Active Campaign changes externally (e.g., from Atalhos de Mesa)
  useEffect(() => {
    const nextSlug = settings.lastActiveCampaignSlug;
    if (nextSlug === prevSettingsCampaignRef.current) return;
    prevSettingsCampaignRef.current = nextSlug;
    if (!nextSlug) return;
    const match = index.campaigns.find((c) => c.slug === nextSlug);
    if (!match) return;
    if (
      route.mode === "hub" &&
      route.kind === "campaign" &&
      route.campaignSlug !== match.slug
    ) {
      navigate({
        mode: "hub",
        kind: "campaign",
        campaignSlug: match.slug,
        campaignTab: route.campaignTab,
      });
    }
  }, [settings.lastActiveCampaignSlug, index.campaigns, route, navigate]);

  // Close campaign dropdown on outside click or Escape
  useEffect(() => {
    if (!switcherOpen) return;
    const onPointerDown = (evt: MouseEvent): void => {
      const target = evt.target as Node | null;
      if (switcherRef.current && target && !switcherRef.current.contains(target)) {
        setSwitcherOpen(false);
      }
    };
    const onKeyDown = (evt: KeyboardEvent): void => {
      if (evt.key === "Escape") {
        setSwitcherOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [switcherOpen]);

  // Respond to external Obsidian commands (Create, NotebookLM, 3-Tabs, History)
  useEffect(() => {
    if (!initialAction || initialAction.nonce === lastActionNonceRef.current) {
      return;
    }
    lastActionNonceRef.current = initialAction.nonce;

    switch (initialAction.kind) {
      case "create":
        setCreateModalState({ open: true });
        break;
      case "notebooklm":
        setNotebookLmOpen(true);
        break;
      case "open-hub":
        if (defaultActiveCampaign) {
          navigate({
            mode: "hub",
            kind: "campaign",
            campaignSlug: defaultActiveCampaign.slug,
            campaignTab: "book",
          });
        } else {
          navigate(INITIAL_HUB_ROUTE);
        }
        break;
      case "open-notebooks":
        void plugin.activateNotebooksView();
        break;
      case "open-chronicle":
        void plugin.activateChronicleView();
        break;
      case "navigate-back":
        handleGoBack();
        break;
      case "navigate-forward":
        handleGoForward();
        break;
    }
  }, [initialAction, navigate, handleGoBack, handleGoForward]);

  // Keyboard & Mouse Side-Button History Navigation (Alt+←/→, Ctrl+Alt+←/→, Meta+[/], Mouse buttons 3/4)
  useEffect(() => {
    const isHubLeafActive = (): boolean => {
      const node = rootRef.current;
      if (!node) return false;
      if (node.contains(document.activeElement)) return true;
      const leaf = node.closest(".workspace-leaf");
      return Boolean(leaf && leaf.classList.contains("mod-active"));
    };

    const onKeyDown = (evt: KeyboardEvent): void => {
      if (isEditableElement(evt.target)) return;
      if (!isHubLeafActive()) return;

      const isAltBack = evt.altKey && !evt.shiftKey && evt.key === "ArrowLeft";
      const isAltForward =
        evt.altKey && !evt.shiftKey && evt.key === "ArrowRight";
      const isMetaBack =
        evt.metaKey && !evt.altKey && !evt.ctrlKey && evt.key === "[";
      const isMetaForward =
        evt.metaKey && !evt.altKey && !evt.ctrlKey && evt.key === "]";

      if ((isAltBack || isMetaBack) && hasBack) {
        evt.preventDefault();
        evt.stopPropagation();
        handleGoBack();
      } else if ((isAltForward || isMetaForward) && hasForward) {
        evt.preventDefault();
        evt.stopPropagation();
        handleGoForward();
      }
    };

    const onMouseDown = (evt: MouseEvent): void => {
      if (evt.button !== 3 && evt.button !== 4) return;
      const node = rootRef.current;
      if (!node) return;
      const insideHub =
        evt.target instanceof Node ? node.contains(evt.target) : false;
      if (!insideHub && !isHubLeafActive()) return;

      if (evt.button === 3 && hasBack) {
        evt.preventDefault();
        evt.stopPropagation();
        handleGoBack();
      } else if (evt.button === 4 && hasForward) {
        evt.preventDefault();
        evt.stopPropagation();
        handleGoForward();
      }
    };

    const onAuxClick = (evt: MouseEvent): void => {
      if (evt.button !== 3 && evt.button !== 4) return;
      const node = rootRef.current;
      if (!node) return;
      const insideHub =
        evt.target instanceof Node ? node.contains(evt.target) : false;
      if (!insideHub && !isHubLeafActive()) return;

      if ((evt.button === 3 && hasBack) || (evt.button === 4 && hasForward)) {
        evt.preventDefault();
        evt.stopPropagation();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousedown", onMouseDown, true);
    window.addEventListener("auxclick", onAuxClick, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousedown", onMouseDown, true);
      window.removeEventListener("auxclick", onAuxClick, true);
    };
  }, [hasBack, hasForward, handleGoBack, handleGoForward]);

  const lang = useMemo(
    () => resolveLanguage(settings.language, obsidianLocale),
    [settings.language, obsidianLocale]
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(lang, key, params),
    [lang]
  );

  const activeCampaignSlug: string | null =
    route.mode === "hub"
      ? route.kind === "campaign"
        ? route.campaignSlug
        : null
      : route.kind === "book"
      ? route.campaignSlug ?? null
      : null;

  const activeCharacter: PcRecord | undefined = useMemo(() => {
    if (route.mode !== "notebooks" || route.kind !== "book" || !route.pcPath) {
      return undefined;
    }
    return index.pcs.find((p) => p.path === route.pcPath);
  }, [route, index.pcs]);

  const activeCampaign: CampaignRecord | undefined = useMemo(() => {
    if (activeCharacter) {
      return index.campaigns.find(
        (c) => c.slug === activeCharacter.campaignSlug
      );
    }
    if (!activeCampaignSlug) return undefined;
    return index.campaigns.find((c) => c.slug === activeCampaignSlug);
  }, [activeCharacter, activeCampaignSlug, index.campaigns]);

  const inspectedEntityPath: string | null =
    route.mode === "hub" ? route.entityPath ?? null : null;

  const inspectedEntity: AnyEntityRecord | undefined = useMemo(() => {
    if (!inspectedEntityPath) return undefined;
    return index.byPath[inspectedEntityPath];
  }, [inspectedEntityPath, index.byPath]);

  const previousEntityTitle: string | undefined = useMemo(() => {
    if (history.index <= 0) return undefined;
    const prevRoute = history.entries[history.index - 1];
    if (prevRoute?.mode === "hub" && prevRoute.entityPath) {
      return index.byPath[prevRoute.entityPath]?.title;
    }
    return undefined;
  }, [history, index.byPath]);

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

  const pushEntityPath = useCallback(
    (path: string) => {
      setHistory((prev) => {
        const cur = currentEntry(prev);
        let next: HubRoute;
        if (cur.mode === "hub") {
          next = { ...cur, entityPath: path };
        } else {
          next = {
            mode: "hub",
            kind: "global",
            globalTab: "storefront",
            entityPath: path,
          };
        }
        return pushHistory(prev, next, areHubRoutesEqual);
      });
    },
    []
  );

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

  const handleSelectGlobalTab = useCallback(
    (tab: HubGlobalTab) => {
      navigate({ mode: "hub", kind: "global", globalTab: tab });
    },
    [navigate]
  );

  const handleOpenCampaign = useCallback(
    (campaign: CampaignRecord, tab: HubCampaignTab = "book") => {
      navigate({
        mode: "hub",
        kind: "campaign",
        campaignSlug: campaign.slug,
        campaignTab: tab,
      });
      void plugin.saveSettings({ lastActiveCampaignSlug: campaign.slug });
    },
    [navigate, plugin]
  );

  const handleContinueCampaign = useCallback(
    (campaign: CampaignRecord, sessionPath?: string) => {
      navigate({
        mode: "hub",
        kind: "campaign",
        campaignSlug: campaign.slug,
        campaignTab: "book",
        sessionPath,
      });
      void plugin.saveSettings({ lastActiveCampaignSlug: campaign.slug });
    },
    [navigate, plugin]
  );

  const handleOpenCampaignInBook = useCallback(
    (
      bookMode: "notebooks" | "chronicle",
      campaignSlug: string,
      options?: { sessionPath?: string; pageAnchor?: string }
    ) => {
      if (bookMode === "notebooks") {
        void plugin.activateNotebooksView({
          campaignSlug,
          sessionPath: options?.sessionPath,
          pageAnchor: options?.pageAnchor,
        });
      } else {
        void plugin.activateChronicleView({
          campaignSlug,
          sessionPath: options?.sessionPath,
          pageAnchor: options?.pageAnchor,
        });
      }
      void plugin.saveSettings({ lastActiveCampaignSlug: campaignSlug });
    },
    [plugin]
  );

  const handleBookAnchorChange = useCallback(
    (
      bookMode: "notebooks" | "chronicle",
      campaignSlug: string | undefined,
      pageAnchor: string,
      sessionPath?: string,
      pcPath?: string
    ) => {
      // Do NOT bump routeSyncNonce here: GrimoireBookView already animated locally!
      if (bookMode === "notebooks") {
        navigate({
          mode: "notebooks",
          kind: "book",
          campaignSlug,
          pcPath,
          pageAnchor,
          sessionPath,
        });
      } else if (campaignSlug) {
        navigate({
          mode: "chronicle",
          kind: "book",
          campaignSlug,
          pageAnchor,
          sessionPath,
        });
      }
    },
    [navigate]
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

  const isImmersiveBook =
    (route.mode === "notebooks" || route.mode === "chronicle") &&
    route.kind === "book" &&
    Boolean(activeCharacter || activeCampaign);

  const detailBackLabel = useMemo(() => {
    if (route.mode === "hub" && route.kind === "campaign") {
      return t(`tab.${route.campaignTab}`);
    }
    if (route.mode === "hub" && route.kind === "global") {
      if (route.globalTab === "characters") return t("nav.characters");
      if (route.globalTab === "supplements") return t("nav.supplements");
    }
    return t("nav.storefront");
  }, [route, t]);

  const rootClasses = [
    "rvh-root",
    settings.themePreset === "parchment"
      ? "rvh-theme-parchment"
      : "rvh-theme-native",
    isDark ? "rvh-dark" : "rvh-light",
    isImmersiveBook ? "rvh-root--immersive" : "",
    hasModalOpen ? "has-modal-open" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const activeGlobalTab: HubGlobalTab =
    route.mode === "hub" && route.kind === "global"
      ? route.globalTab
      : "storefront";

  return (
    <HubProvider value={contextValue}>
      <div ref={rootRef} className={rootClasses}>
        {/* Single Unified Slim Hub Navigation Bar — Strictly Isolated to RPG Vault */}
        {!isImmersiveBook && (
          <header className="rvh-topbar rvh-topbar--unified">
            <div className="rvh-topbar-left">
              <div className="rvh-history-controls">
                <button
                  type="button"
                  className="rvh-icon-btn rvh-icon-btn--sm rvh-history-btn"
                  onClick={handleGoBack}
                  disabled={!hasBack}
                  title={t("nav.backHistory")}
                  aria-label={t("nav.backHistory")}
                >
                  <IconArrowLeft size={14} />
                </button>
                <button
                  type="button"
                  className="rvh-icon-btn rvh-icon-btn--sm rvh-history-btn"
                  onClick={handleGoForward}
                  disabled={!hasForward}
                  title={t("nav.forwardHistory")}
                  aria-label={t("nav.forwardHistory")}
                >
                  <IconArrowRight size={14} />
                </button>
              </div>

              {/* Isolated Hub Sections: Active Campaign Dropdown | Characters | Supplements */}
              <nav
                className="rvh-topbar-tabs"
                aria-label={t("app.name")}
              >
                <div
                  ref={switcherRef}
                  className={
                    switcherOpen
                      ? "rvh-campaign-switcher rvh-campaign-switcher--open"
                      : "rvh-campaign-switcher"
                  }
                >
                  <button
                    type="button"
                    className={
                      route.mode === "hub" &&
                      !inspectedEntity &&
                      (route.kind === "campaign" || activeGlobalTab === "storefront")
                        ? "rvh-topbar-tab rvh-topbar-tab--active rvh-campaign-switcher-trigger"
                        : "rvh-topbar-tab rvh-campaign-switcher-trigger"
                    }
                    aria-haspopup="menu"
                    aria-expanded={switcherOpen}
                    title={t("switcher.selectCampaign")}
                    onClick={() => {
                      const isAwayFromCampaign =
                        Boolean(inspectedEntity) ||
                        (route.mode === "hub" &&
                          route.kind === "global" &&
                          activeGlobalTab !== "storefront");
                      if (isAwayFromCampaign && defaultActiveCampaign && !switcherOpen) {
                        navigate({
                          mode: "hub",
                          kind: "campaign",
                          campaignSlug: defaultActiveCampaign.slug,
                          campaignTab: "book",
                        });
                      } else {
                        setSwitcherOpen((prev) => !prev);
                      }
                    }}
                  >
                    {route.kind === "global" && activeGlobalTab === "storefront" ? (
                      <IconCompass size={14} />
                    ) : defaultActiveCampaign ? (
                      <span
                        className="rvh-switcher-dot"
                        style={{
                          backgroundColor:
                            defaultActiveCampaign.accent || "var(--rvh-accent)",
                        }}
                        aria-hidden="true"
                      />
                    ) : (
                      <IconCompass size={14} />
                    )}
                    <span className="rvh-switcher-label">
                      {route.kind === "global" && activeGlobalTab === "storefront"
                        ? t("nav.storefront")
                        : activeCampaign?.title ??
                          defaultActiveCampaign?.title ??
                          t("switcher.noCampaign")}
                    </span>
                    <span
                      className="rvh-switcher-caret"
                      onClick={(evt) => {
                        evt.stopPropagation();
                        setSwitcherOpen((prev) => !prev);
                      }}
                    >
                      <IconChevronDown size={13} />
                    </span>
                  </button>

                  {switcherOpen && (
                    <div
                      className="rvh-campaign-switcher-menu"
                      role="menu"
                      aria-label={t("switcher.activeCampaignLabel")}
                    >
                      <div className="rvh-switcher-menu-heading">
                        {t("switcher.activeCampaignLabel")}
                      </div>

                      {index.campaigns.length > 0 && (
                        <div className="rvh-switcher-menu-list">
                          {index.campaigns.map((camp) => {
                            const isCurrent =
                              (activeCampaign?.slug ?? defaultActiveCampaign?.slug) ===
                              camp.slug;
                            return (
                              <button
                                key={camp.path}
                                type="button"
                                role="menuitemradio"
                                aria-checked={isCurrent}
                                className={
                                  isCurrent
                                    ? "rvh-switcher-item rvh-switcher-item--active"
                                    : "rvh-switcher-item"
                                }
                                onClick={() => {
                                  setSwitcherOpen(false);
                                  handleOpenCampaign(camp, "book");
                                }}
                              >
                                <span
                                  className="rvh-switcher-dot"
                                  style={{
                                    backgroundColor:
                                      camp.accent || "var(--rvh-accent)",
                                  }}
                                  aria-hidden="true"
                                />
                                <span className="rvh-switcher-item-copy">
                                  <span className="rvh-switcher-item-title">
                                    {camp.title}
                                  </span>
                                  <span className="rvh-switcher-item-meta">
                                    {t(`role.${camp.role}`)} · {camp.system}
                                  </span>
                                </span>
                                {isCurrent && (
                                  <span className="rvh-switcher-item-check">
                                    <IconCheck size={13} />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="rvh-switcher-menu-divider" />

                      <button
                        type="button"
                        role="menuitem"
                        className={
                          route.kind === "global" &&
                          activeGlobalTab === "storefront" &&
                          !inspectedEntity
                            ? "rvh-switcher-action rvh-switcher-action--active"
                            : "rvh-switcher-action"
                        }
                        onClick={() => {
                          setSwitcherOpen(false);
                          handleSelectGlobalTab("storefront");
                        }}
                      >
                        <IconCompass size={14} />
                        <span>{t("switcher.allCampaigns")}</span>
                        <span className="rvh-tab-count">
                          {index.campaigns.length}
                        </span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        className="rvh-switcher-action"
                        onClick={() => {
                          setSwitcherOpen(false);
                          setCreateModalState({
                            open: true,
                            defaultType: "campaign",
                          });
                        }}
                      >
                        <IconPlus size={14} />
                        <span>{t("switcher.newCampaign")}</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className={
                    route.mode === "hub" &&
                    route.kind === "global" &&
                    !inspectedEntity &&
                    activeGlobalTab === "characters"
                      ? "rvh-topbar-tab rvh-topbar-tab--active"
                      : "rvh-topbar-tab"
                  }
                  onClick={() => {
                    setSwitcherOpen(false);
                    handleSelectGlobalTab("characters");
                  }}
                >
                  <IconShield size={14} />
                  <span>{t("nav.characters")}</span>
                  <span className="rvh-tab-count">{index.pcs.length}</span>
                </button>

                {showSupplementsTab ? (
                  <button
                    type="button"
                    className={
                      route.mode === "hub" &&
                      route.kind === "global" &&
                      !inspectedEntity &&
                      activeGlobalTab === "supplements"
                        ? "rvh-topbar-tab rvh-topbar-tab--active"
                        : "rvh-topbar-tab"
                    }
                    onClick={() => {
                      setSwitcherOpen(false);
                      handleSelectGlobalTab("supplements");
                    }}
                  >
                    <IconSkull size={14} />
                    <span>{t("nav.supplements")}</span>
                    <span className="rvh-tab-count">{supplementsCount}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rvh-reveal-zero-pill"
                    onClick={() => {
                      setSwitcherOpen(false);
                      setRevealEmptySupplements(true);
                      handleSelectGlobalTab("supplements");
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
        )}

        {/* Main Viewport */}
        <main
          className={
            isImmersiveBook ? "rvh-main rvh-main--immersive" : "rvh-main"
          }
        >
          {isImmersiveBook && (activeCharacter || activeCampaign) ? (
            <GrimoireBookView
              mode={route.mode === "chronicle" ? "chronicle" : "notebook"}
              campaign={activeCampaign}
              character={activeCharacter}
              gmViewEnabled={activeCampaign?.role === "gm"}
              routePageAnchor={
                route.kind === "book" ? route.pageAnchor : undefined
              }
              routeSessionPath={
                route.kind === "book" ? route.sessionPath : undefined
              }
              routeSyncNonce={routeSyncNonce}
              onBackToShelf={() =>
                navigate(
                  route.mode === "chronicle"
                    ? { mode: "chronicle", kind: "shelf" }
                    : {
                        mode: "notebooks",
                        kind: "shelf",
                        shelfTab: activeCharacter ? "characters" : "campaigns",
                      }
                )
              }
              onAnchorChange={(pageAnchor, sessionPath) =>
                handleBookAnchorChange(
                  route.mode === "chronicle" ? "chronicle" : "notebooks",
                  activeCampaign?.slug,
                  pageAnchor,
                  sessionPath,
                  activeCharacter?.path
                )
              }
              onOpenInChronicle={
                activeCampaign
                  ? (sessionPath) =>
                      handleOpenCampaignInBook("chronicle", activeCampaign.slug, {
                        sessionPath,
                      })
                  : undefined
              }
              onOpenEntityInNotebook={
                activeCampaign
                  ? (targetName) =>
                      handleOpenCampaignInBook("notebooks", activeCampaign.slug, {
                        pageAnchor: `entity-name:${targetName}`,
                      })
                  : undefined
              }
            />
          ) : route.mode === "notebooks" ? (
            <BookShelfView
              mode="notebook"
              initialShelfTab={
                route.kind === "shelf" ? route.shelfTab : undefined
              }
              onShelfTabChange={(tab) =>
                navigate({ mode: "notebooks", kind: "shelf", shelfTab: tab })
              }
              onSelectCampaign={(camp) =>
                handleOpenCampaignInBook("notebooks", camp.slug)
              }
              onSelectCharacter={(pc) =>
                void plugin.activateNotebooksView({
                  pcPath: pc.path,
                  campaignSlug: pc.campaignSlug || undefined,
                })
              }
              onCustomizeCampaign={(camp) =>
                handleOpenCampaignInBook("notebooks", camp.slug, {
                  pageAnchor: "grimoire:customizer",
                })
              }
              onCustomizeCharacter={(pc) =>
                void plugin.activateNotebooksView({
                  pcPath: pc.path,
                  campaignSlug: pc.campaignSlug || undefined,
                  pageAnchor: "grimoire:customizer",
                })
              }
              onCreateCampaign={() =>
                setCreateModalState({ open: true, defaultType: "campaign" })
              }
              onCreateCharacter={() =>
                setCreateModalState({ open: true, defaultType: "pc" })
              }
            />
          ) : route.mode === "chronicle" ? (
            <BookShelfView
              mode="chronicle"
              onSelectCampaign={(camp) =>
                handleOpenCampaignInBook("chronicle", camp.slug)
              }
              onCustomizeCampaign={(camp) =>
                handleOpenCampaignInBook("chronicle", camp.slug, {
                  pageAnchor: "grimoire:customizer",
                })
              }
              onCreateCampaign={() =>
                setCreateModalState({ open: true, defaultType: "campaign" })
              }
            />
          ) : inspectedEntity ? (
            <EntityDetailPage
              entity={inspectedEntity}
              campaignAccent={
                index.campaigns.find(
                  (c) => c.slug === inspectedEntity.campaignSlug
                )?.accent ?? activeCampaign?.accent
              }
              backLabel={detailBackLabel}
              previousTitle={previousEntityTitle}
              onBack={() => {
                if (hasBack) {
                  handleGoBack();
                } else if (route.mode === "hub") {
                  navigate({ ...route, entityPath: undefined });
                }
              }}
              onBackToRoot={() => {
                if (route.mode === "hub") {
                  navigate({ ...route, entityPath: undefined });
                }
              }}
            />
          ) : route.kind === "campaign" && activeCampaign ? (
            <CampaignWorkspace
              campaign={activeCampaign}
              activeTab={route.campaignTab}
              initialSessionPath={route.sessionPath}
              onChangeTab={(nextTab) =>
                navigate({
                  mode: "hub",
                  kind: "campaign",
                  campaignSlug: activeCampaign.slug,
                  campaignTab: nextTab,
                })
              }
              onBackToStorefront={() => navigate(INITIAL_HUB_ROUTE)}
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
                  onSelectSessionPath={(sessionPath) =>
                    navigate({
                      mode: "hub",
                      kind: "campaign",
                      campaignSlug: camp.slug,
                      campaignTab: "book",
                      sessionPath,
                    })
                  }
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
          ) : activeGlobalTab === "storefront" ? (
            <StorefrontView
              onOpenCampaign={(c, tab) => handleOpenCampaign(c, tab ?? "book")}
              onContinueCampaign={handleContinueCampaign}
              onCreateCampaign={() =>
                setCreateModalState({ open: true, defaultType: "campaign" })
              }
            />
          ) : activeGlobalTab === "characters" ? (
            <GlobalCharactersView />
          ) : (
            <SupplementsView
              onCreateMonster={() =>
                setCreateModalState({ open: true, defaultType: "monster" })
              }
            />
          )}
        </main>

        {/* Modals (Create & Export only; Entity Inspection is inline!) */}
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
