import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  getLanguage,
  ItemView,
  type App,
  type ViewStateResult,
  type WorkspaceLeaf,
} from "obsidian";
import {
  canGoBack,
  canGoForward,
  createHistory,
  currentEntry,
  goBack,
  goForward,
  pushHistory,
  type HubTopMode,
  type NavigationHistory,
} from "../data/navigationHistory";
import { normalizeEntityName } from "../data/schema";
import type {
  AnyEntityRecord,
  CampaignRecord,
  GrimoireBookMode,
  HubSettings,
  PcRecord,
  VaultIndex,
} from "../data/types";
import { resolveLanguage, t as translate, type TranslationKey } from "../i18n/index";
import { resolveVaultImageSrc } from "../services/vaultScanner";
import { BookShelfView, type NotebookShelfTab } from "./BookShelfView";
import { GrimoireBookView } from "./GrimoireBookView";
import {
  HubProvider,
  type BookViewTarget,
  type HubContextValue,
  type HubPluginApi,
} from "./HubContext";
import type { HubViewHost } from "./HubView";
import {
  IconArrowLeft,
  IconArrowRight,
  IconBookOpen,
  IconCompass,
  IconFeather,
  IconLayoutColumns,
  IconRefresh,
  IconSettings,
} from "./icons";

export const NOTEBOOKS_VIEW_TYPE = "rpg-vault-notebooks-view";
export const CHRONICLE_VIEW_TYPE = "rpg-vault-chronicle-view";

type BookTabRoute =
  | { readonly kind: "shelf"; readonly shelfTab?: NotebookShelfTab }
  | {
      readonly kind: "book";
      readonly campaignSlug?: string;
      readonly pcPath?: string;
      readonly pageAnchor?: string;
      readonly sessionPath?: string;
    };

function areBookRoutesEqual(a: BookTabRoute, b: BookTabRoute): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "shelf" && b.kind === "shelf") {
    return (a.shelfTab ?? "characters") === (b.shelfTab ?? "characters");
  }
  if (a.kind !== "book" || b.kind !== "book") return false;
  return (
    (a.campaignSlug ?? "") === (b.campaignSlug ?? "") &&
    (a.pcPath ?? "") === (b.pcPath ?? "") &&
    (a.pageAnchor ?? "") === (b.pageAnchor ?? "") &&
    (a.sessionPath ?? "") === (b.sessionPath ?? "")
  );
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

interface BookShelfTabAppProps {
  mode: GrimoireBookMode;
  app: App;
  plugin: HubPluginApi;
  index: VaultIndex;
  settings: HubSettings;
  obsidianLocale: string;
  initialState?: BookViewTarget;
  pendingTarget?: { target: BookViewTarget; nonce: number };
  pendingNav?: { dir: "back" | "forward"; nonce: number };
  onRoutePersist: (state: BookViewTarget) => void;
}

const BookShelfTabApp: React.FC<BookShelfTabAppProps> = ({
  mode,
  app,
  plugin,
  index,
  settings,
  obsidianLocale,
  initialState,
  pendingTarget,
  pendingNav,
  onRoutePersist,
}) => {
  const isChronicle = mode === "chronicle";

  const [history, setHistory] = useState<NavigationHistory<BookTabRoute>>(() => {
    if (initialState?.pcPath && !isChronicle) {
      return createHistory<BookTabRoute>({
        kind: "book",
        pcPath: initialState.pcPath,
        campaignSlug: initialState.campaignSlug,
        pageAnchor: initialState.pageAnchor,
        sessionPath: initialState.sessionPath,
      });
    }
    if (initialState?.campaignSlug) {
      return createHistory<BookTabRoute>({
        kind: "book",
        campaignSlug: initialState.campaignSlug,
        pageAnchor: initialState.pageAnchor,
        sessionPath: initialState.sessionPath,
      });
    }
    return createHistory<BookTabRoute>({
      kind: "shelf",
      shelfTab: isChronicle ? "campaigns" : "characters",
    });
  });
  const [routeSyncNonce, setRouteSyncNonce] = useState<number>(() =>
    initialState?.campaignSlug || initialState?.pcPath ? 1 : 0
  );
  const [isDark, setIsDark] = useState<boolean>(detectDarkMode);
  const [refreshing, setRefreshing] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastTargetNonceRef = useRef<number>(0);
  const lastNavNonceRef = useRef<number>(0);

  const route = currentEntry(history);
  const hasBack = canGoBack(history);
  const hasForward = canGoForward(history);

  const navigate = useCallback(
    (next: BookTabRoute, options?: { syncBook?: boolean }) => {
      setHistory((prev) => pushHistory(prev, next, areBookRoutesEqual));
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

  // Persist current route back to ItemView state so Obsidian restores it on restart
  useEffect(() => {
    if (route.kind === "book") {
      onRoutePersist({
        campaignSlug: route.campaignSlug,
        pcPath: route.pcPath,
        pageAnchor: route.pageAnchor,
        sessionPath: route.sessionPath,
      });
    } else {
      onRoutePersist({});
    }
  }, [route, onRoutePersist]);

  // Apply external target jumps (e.g., from Hub -> Notebook / Chronicle / Character Journal)
  useEffect(() => {
    if (!pendingTarget || pendingTarget.nonce === lastTargetNonceRef.current) {
      return;
    }
    lastTargetNonceRef.current = pendingTarget.nonce;

    const { campaignSlug, pcPath, sessionPath, pageAnchor } =
      pendingTarget.target;
    if (pcPath && !isChronicle) {
      navigate(
        {
          kind: "book",
          pcPath,
          campaignSlug,
          sessionPath,
          pageAnchor,
        },
        { syncBook: true }
      );
      return;
    }
    if (campaignSlug) {
      navigate(
        {
          kind: "book",
          campaignSlug,
          sessionPath,
          pageAnchor,
        },
        { syncBook: true }
      );
      void plugin.saveSettings({ lastActiveCampaignSlug: campaignSlug });
    }
  }, [pendingTarget, isChronicle, navigate, plugin]);

  // Apply external Back / Forward commands
  useEffect(() => {
    if (!pendingNav || pendingNav.nonce === lastNavNonceRef.current) {
      return;
    }
    lastNavNonceRef.current = pendingNav.nonce;

    if (pendingNav.dir === "back") {
      handleGoBack();
    } else {
      handleGoForward();
    }
  }, [pendingNav, handleGoBack, handleGoForward]);

  // React to Obsidian Light/Dark theme changes live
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

  // Keyboard & Mouse Side-Button History Navigation scoped strictly to this active tab leaf
  useEffect(() => {
    const isTabLeafActive = (): boolean => {
      const node = rootRef.current;
      if (!node) return false;
      if (node.contains(document.activeElement)) return true;
      const leaf = node.closest(".workspace-leaf");
      return Boolean(leaf && leaf.classList.contains("mod-active"));
    };

    const onKeyDown = (evt: KeyboardEvent): void => {
      if (isEditableElement(evt.target)) return;
      if (!isTabLeafActive()) return;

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
      const inside =
        evt.target instanceof Node ? node.contains(evt.target) : false;
      if (!inside && !isTabLeafActive()) return;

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
      const inside =
        evt.target instanceof Node ? node.contains(evt.target) : false;
      if (!inside && !isTabLeafActive()) return;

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

  const activeCharacter: PcRecord | undefined = useMemo(() => {
    if (route.kind !== "book" || !route.pcPath || isChronicle) return undefined;
    return index.pcs.find((p) => p.path === route.pcPath);
  }, [route, index.pcs, isChronicle]);

  const activeCampaign: CampaignRecord | undefined = useMemo(() => {
    if (route.kind !== "book") return undefined;
    if (activeCharacter) {
      return index.campaigns.find(
        (c) => c.slug === activeCharacter.campaignSlug
      );
    }
    if (!route.campaignSlug) return undefined;
    return index.campaigns.find((c) => c.slug === route.campaignSlug);
  }, [route, activeCharacter, index.campaigns]);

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

  const openEntity = useCallback(
    (entity: AnyEntityRecord) => {
      void openNote(entity.path);
    },
    [openNote]
  );

  const openEntityByPath = useCallback(
    (path: string): boolean => {
      if (index.byPath[path]) {
        void openNote(path);
        return true;
      }
      return false;
    },
    [index.byPath, openNote]
  );

  const openEntityByName = useCallback(
    (name: string, campaignSlug?: string): boolean => {
      const norm = normalizeEntityName(name);
      if (!norm) return false;
      const candidates = index.byName[norm];
      if (!candidates || candidates.length === 0) return false;
      const targetSlug = campaignSlug ?? activeCampaign?.slug;
      const preferred = targetSlug
        ? candidates.find((c) => c.campaignSlug === targetSlug) ?? candidates[0]
        : candidates[0];
      void openNote(preferred.path);
      return true;
    },
    [index.byName, activeCampaign?.slug, openNote]
  );

  const handleSwitchTopMode = useCallback(
    (nextMode: HubTopMode) => {
      if (nextMode === "hub") {
        void plugin.activateHubView();
        return;
      }
      if (nextMode === "notebooks") {
        if (!isChronicle) {
          navigate({ kind: "shelf" });
        } else {
          void plugin.activateNotebooksView();
        }
        return;
      }
      if (isChronicle) {
        navigate({ kind: "shelf" });
      } else {
        void plugin.activateChronicleView();
      }
    },
    [plugin, isChronicle, navigate]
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

  const isImmersiveBook =
    route.kind === "book" && Boolean(activeCharacter || activeCampaign);

  const rootClasses = [
    "rvh-root",
    settings.themePreset === "parchment"
      ? "rvh-theme-parchment"
      : "rvh-theme-native",
    isDark ? "rvh-dark" : "rvh-light",
    isImmersiveBook ? "rvh-root--immersive" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <HubProvider value={contextValue}>
      <div ref={rootRef} className={rootClasses}>
        {!isImmersiveBook && (
          <header className="rvh-topbar">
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

              <button
                type="button"
                className="rvh-brand"
                onClick={() => void plugin.activateHubView()}
              >
                <span className="rvh-brand-mark">
                  {isChronicle ? (
                    <IconFeather size={16} />
                  ) : (
                    <IconBookOpen size={16} />
                  )}
                </span>
                <span className="rvh-brand-text">
                  {isChronicle
                    ? t("nav.modeChronicle")
                    : t("nav.modeNotebooks")}
                </span>
              </button>

              {/* Quick Switcher Between the 3 Separate Native Obsidian Tabs */}
              <nav
                className="rvh-global-nav rvh-mode-nav"
                aria-label={t("app.name")}
              >
                <button
                  type="button"
                  className="rvh-nav-pill"
                  onClick={() => handleSwitchTopMode("hub")}
                >
                  <IconCompass size={14} />
                  <span>{t("nav.modeHub")}</span>
                </button>

                <button
                  type="button"
                  className={
                    !isChronicle
                      ? "rvh-nav-pill rvh-nav-pill--active"
                      : "rvh-nav-pill"
                  }
                  onClick={() => handleSwitchTopMode("notebooks")}
                >
                  <IconBookOpen size={14} />
                  <span>{t("nav.modeNotebooks")}</span>
                  <span className="rvh-nav-badge">
                    {index.pcs.filter((p) => p.isMine).length +
                      index.campaigns.length}
                  </span>
                </button>

                <button
                  type="button"
                  className={
                    isChronicle
                      ? "rvh-nav-pill rvh-nav-pill--active"
                      : "rvh-nav-pill"
                  }
                  onClick={() => handleSwitchTopMode("chronicle")}
                >
                  <IconFeather size={14} />
                  <span>{t("nav.modeChronicle")}</span>
                </button>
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

        <main
          className={
            isImmersiveBook
              ? "rvh-main rvh-main--immersive"
              : "rvh-main rvh-main--shelf"
          }
        >
          {isImmersiveBook && (activeCharacter || activeCampaign) ? (
            <GrimoireBookView
              mode={mode}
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
              canGoBack={hasBack}
              canGoForward={hasForward}
              onGoBack={handleGoBack}
              onGoForward={handleGoForward}
              onBackToShelf={() =>
                navigate({
                  kind: "shelf",
                  shelfTab: activeCharacter ? "characters" : "campaigns",
                })
              }
              onSwitchTopMode={handleSwitchTopMode}
              onAnchorChange={(pageAnchor, sessionPath) =>
                navigate({
                  kind: "book",
                  campaignSlug: activeCharacter
                    ? activeCampaign?.slug
                    : activeCampaign?.slug,
                  pcPath: activeCharacter?.path,
                  pageAnchor,
                  sessionPath,
                })
              }
              onOpenInChronicle={
                activeCampaign
                  ? (sessionPath) =>
                      void plugin.activateChronicleView({
                        campaignSlug: activeCampaign.slug,
                        sessionPath,
                      })
                  : undefined
              }
              onOpenEntityInNotebook={
                activeCampaign
                  ? (targetName) =>
                      void plugin.activateNotebooksView({
                        campaignSlug: activeCampaign.slug,
                        pageAnchor: `entity-name:${targetName}`,
                      })
                  : undefined
              }
            />
          ) : (
            <BookShelfView
              mode={mode}
              initialShelfTab={
                route.kind === "shelf" ? route.shelfTab : undefined
              }
              onShelfTabChange={(tab) =>
                navigate({ kind: "shelf", shelfTab: tab })
              }
              onSelectCampaign={(camp) => {
                navigate(
                  { kind: "book", campaignSlug: camp.slug },
                  { syncBook: true }
                );
                void plugin.saveSettings({ lastActiveCampaignSlug: camp.slug });
              }}
              onSelectCharacter={(pc) => {
                navigate(
                  {
                    kind: "book",
                    pcPath: pc.path,
                    campaignSlug: pc.campaignSlug || undefined,
                  },
                  { syncBook: true }
                );
              }}
              onCustomizeCampaign={(camp) => {
                navigate(
                  {
                    kind: "book",
                    campaignSlug: camp.slug,
                    pageAnchor: "grimoire:customizer",
                  },
                  { syncBook: true }
                );
                void plugin.saveSettings({ lastActiveCampaignSlug: camp.slug });
              }}
              onCustomizeCharacter={(pc) => {
                navigate(
                  {
                    kind: "book",
                    pcPath: pc.path,
                    campaignSlug: pc.campaignSlug || undefined,
                    pageAnchor: "grimoire:customizer",
                  },
                  { syncBook: true }
                );
              }}
              onCreateCampaign={() => plugin.openCreateEntityModal("campaign")}
              onCreateCharacter={() => plugin.openCreateEntityModal("pc")}
            />
          )}
        </main>
      </div>
    </HubProvider>
  );
};

abstract class BaseBookTabView extends ItemView {
  protected readonly host: HubViewHost;
  protected abstract readonly bookMode: GrimoireBookMode;

  private root: Root | null = null;
  private unsubscribe: (() => void) | null = null;
  private seq = 0;
  private persistedState: BookViewTarget = {};
  private pendingTarget: { target: BookViewTarget; nonce: number } | undefined;
  private pendingNav: { dir: "back" | "forward"; nonce: number } | undefined;

  constructor(leaf: WorkspaceLeaf, host: HubViewHost) {
    super(leaf);
    this.host = host;
  }

  getState(): Record<string, unknown> {
    return {
      ...super.getState(),
      campaignSlug: this.persistedState.campaignSlug,
      pcPath: this.persistedState.pcPath,
      pageAnchor: this.persistedState.pageAnchor,
      sessionPath: this.persistedState.sessionPath,
    };
  }

  async setState(
    state: unknown,
    result: ViewStateResult
  ): Promise<void> {
    if (state && typeof state === "object") {
      const s = state as Record<string, unknown>;
      const campaignSlug =
        typeof s.campaignSlug === "string" && s.campaignSlug.trim()
          ? s.campaignSlug.trim()
          : undefined;
      const pcPath =
        typeof s.pcPath === "string" && s.pcPath.trim()
          ? s.pcPath.trim()
          : undefined;
      const pageAnchor =
        typeof s.pageAnchor === "string" && s.pageAnchor.trim()
          ? s.pageAnchor.trim()
          : undefined;
      const sessionPath =
        typeof s.sessionPath === "string" && s.sessionPath.trim()
          ? s.sessionPath.trim()
          : undefined;
      this.persistedState = { campaignSlug, pcPath, pageAnchor, sessionPath };
      if (campaignSlug || pcPath) {
        this.seq += 1;
        this.pendingTarget = {
          target: this.persistedState,
          nonce: this.seq,
        };
      }
      this.renderApp();
    }
    await super.setState(state, result);
  }

  openTarget(target?: BookViewTarget): void {
    if (!target || (!target.campaignSlug && !target.pcPath)) return;
    this.persistedState = { ...target };
    this.seq += 1;
    this.pendingTarget = { target, nonce: this.seq };
    this.renderApp();
  }

  triggerNavigation(dir: "back" | "forward"): void {
    this.seq += 1;
    this.pendingNav = { dir, nonce: this.seq };
    this.renderApp();
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("rvh-view-container");
    this.root = createRoot(this.contentEl);
    this.unsubscribe = this.host.subscribe(() => this.renderApp());
    this.renderApp();
  }

  async onClose(): Promise<void> {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
  }

  private renderApp(): void {
    if (!this.root) return;
    const index: VaultIndex = this.host.index;
    const settings: HubSettings = this.host.settings;
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";

    this.root.render(
      <React.StrictMode>
        <BookShelfTabApp
          mode={this.bookMode}
          app={this.app}
          plugin={this.host}
          index={index}
          settings={settings}
          obsidianLocale={locale}
          initialState={this.persistedState}
          pendingTarget={this.pendingTarget}
          pendingNav={this.pendingNav}
          onRoutePersist={(next) => {
            this.persistedState = next;
          }}
        />
      </React.StrictMode>
    );
  }
}

export class NotebooksView extends BaseBookTabView {
  protected readonly bookMode: GrimoireBookMode = "notebook";

  getViewType(): string {
    return NOTEBOOKS_VIEW_TYPE;
  }

  getDisplayText(): string {
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    const lang = resolveLanguage(this.host.settings.language, locale);
    return translate(lang, "nav.modeNotebooks");
  }

  getIcon(): string {
    return "book-open";
  }
}

export class ChronicleView extends BaseBookTabView {
  protected readonly bookMode: GrimoireBookMode = "chronicle";

  getViewType(): string {
    return CHRONICLE_VIEW_TYPE;
  }

  getDisplayText(): string {
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    const lang = resolveLanguage(this.host.settings.language, locale);
    return translate(lang, "nav.modeChronicle");
  }

  getIcon(): string {
    return "feather";
  }
}
