import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  getLanguage,
  ItemView,
  type App,
  type WorkspaceLeaf,
} from "obsidian";
import { buildCampaignThemeVars } from "../data/themes";
import type { EntityType, HubSettings, VaultIndex } from "../data/types";
import {
  resolveLanguage,
  t as translate,
  type TranslationKey,
} from "../i18n/index";
import { countLooseVaultImages } from "../services/imageOrganizerService";
import type { HubPluginApi } from "./HubContext";
import {
  IconBookOpen,
  IconCompass,
  IconDownload,
  IconGem,
  IconImage,
  IconMapPin,
  IconScroll,
  IconShield,
  IconSkull,
  IconUsers,
} from "./icons";

export const QUICK_ACTIONS_VIEW_TYPE = "rpg-vault-actions-pane";

export interface QuickActionsHost extends HubPluginApi {
  subscribe: (listener: () => void) => () => void;
}

interface QuickActionsAppProps {
  app: App;
  host: QuickActionsHost;
  index: VaultIndex;
  settings: HubSettings;
  obsidianLocale: string;
}

const QuickActionsApp: React.FC<QuickActionsAppProps> = ({
  app,
  host,
  index,
  settings,
  obsidianLocale,
}) => {
  const [isDark, setIsDark] = useState<boolean>(() =>
    document.body.classList.contains("theme-dark")
  );

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.body.classList.contains("theme-dark"));
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  const lang = useMemo(
    () => resolveLanguage(settings.language, obsidianLocale),
    [settings.language, obsidianLocale]
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(lang, key, params),
    [lang]
  );

  const activeCampaign = useMemo(() => {
    if (settings.lastActiveCampaignSlug) {
      const match = index.campaigns.find(
        (c) => c.slug === settings.lastActiveCampaignSlug
      );
      if (match) return match;
    }
    return index.campaigns[0];
  }, [index.campaigns, settings.lastActiveCampaignSlug]);

  const looseImageCount = useMemo(
    () => countLooseVaultImages(app),
    [app, index.indexedAt]
  );

  const themeStyle = useMemo(
    () =>
      buildCampaignThemeVars(
        activeCampaign?.accent,
        settings.dynamicCampaignTheme,
        isDark
      ) as React.CSSProperties,
    [activeCampaign?.accent, settings.dynamicCampaignTheme, isDark]
  );

  const handleCampaignChange = (slug: string) => {
    void host.saveSettings({ lastActiveCampaignSlug: slug || undefined });
  };

  const handleCreate = (type: EntityType) => {
    host.openCreateEntityModal(type, activeCampaign?.slug);
  };

  const primaryActions: {
    id: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
    badge?: string;
    variant?: "highlight" | "action";
  }[] = [
    {
      id: "organize-image",
      label: t("quickActions.organizeImage"),
      icon: <IconImage size={15} />,
      onClick: () => host.openImageOrganizerModal(activeCampaign?.slug),
      badge:
        looseImageCount > 0
          ? t("quickActions.looseImagesBadge", { count: looseImageCount })
          : undefined,
      variant: "highlight",
    },
    {
      id: "new-session",
      label: t("quickActions.newSession"),
      icon: <IconBookOpen size={15} />,
      onClick: () => handleCreate("session"),
    },
    {
      id: "new-npc",
      label: t("quickActions.newNpc"),
      icon: <IconUsers size={15} />,
      onClick: () => handleCreate("npc"),
    },
    {
      id: "new-location",
      label: t("quickActions.newLocation"),
      icon: <IconMapPin size={15} />,
      onClick: () => handleCreate("location"),
    },
    {
      id: "new-lore",
      label: t("quickActions.newLore"),
      icon: <IconScroll size={15} />,
      onClick: () => handleCreate("lore"),
    },
    {
      id: "new-item",
      label: t("quickActions.newItem"),
      icon: <IconGem size={15} />,
      onClick: () => handleCreate("item"),
    },
    {
      id: "new-monster",
      label: t("quickActions.newMonster"),
      icon: <IconSkull size={15} />,
      onClick: () => handleCreate("monster"),
    },
  ];

  const rootClasses = [
    "rvh-root",
    "rvh-actions-pane-root",
    settings.themePreset === "parchment"
      ? "rvh-theme-parchment"
      : "rvh-theme-native",
    isDark ? "rvh-dark" : "rvh-light",
  ].join(" ");

  return (
    <div className={rootClasses} style={themeStyle}>
      <div className="rvh-actions-pane-scroll">
        <div className="rvh-actions-pane-head">
          <div className="rvh-actions-pane-eyebrow">
            <IconCompass size={13} />
            <span>{t("quickActions.title")}</span>
          </div>

          <label className="rvh-actions-campaign-field">
            <span className="rvh-actions-campaign-label">
              {t("quickActions.campaignLabel")}
            </span>
            <select
              className="rvh-actions-campaign-select"
              value={activeCampaign?.slug ?? ""}
              onChange={(e) => handleCampaignChange(e.target.value)}
            >
              {index.campaigns.length === 0 ? (
                <option value="">{t("quickActions.noCampaign")}</option>
              ) : (
                index.campaigns.map((camp) => (
                  <option key={camp.slug} value={camp.slug}>
                    {camp.title}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>

        <div className="rvh-actions-btn-stack">
          {primaryActions.map((act) => (
            <button
              key={act.id}
              type="button"
              className={
                act.variant === "highlight"
                  ? "rvh-qa-btn rvh-qa-btn--highlight"
                  : "rvh-qa-btn"
              }
              onClick={act.onClick}
            >
              <span className="rvh-qa-btn-left">
                {act.icon}
                <span>{act.label}</span>
              </span>
              {act.badge && <span className="rvh-qa-badge">{act.badge}</span>}
            </button>
          ))}
        </div>

        <div className="rvh-actions-divider" />

        <div className="rvh-actions-footer-stack">
          <button
            type="button"
            className="rvh-qa-sub-btn"
            onClick={() => host.openNotebookLmModal(activeCampaign?.slug)}
          >
            <IconDownload size={13} />
            <span>{t("action.notebookLm")}</span>
          </button>
          <button
            type="button"
            className="rvh-qa-sub-btn"
            onClick={() => void host.activateCharacterPane()}
          >
            <IconShield size={13} />
            <span>{t("quickActions.openCharacterPane")}</span>
          </button>
          <button
            type="button"
            className="rvh-qa-sub-btn"
            onClick={() => void host.activateHubView()}
          >
            <IconCompass size={13} />
            <span>{t("quickActions.openHub")}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export class QuickActionsView extends ItemView {
  private readonly host: QuickActionsHost;
  private root: Root | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(leaf: WorkspaceLeaf, host: QuickActionsHost) {
    super(leaf);
    this.host = host;
  }

  getViewType(): string {
    return QUICK_ACTIONS_VIEW_TYPE;
  }

  getDisplayText(): string {
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    const lang = resolveLanguage(this.host.settings.language, locale);
    return translate(lang, "quickActions.title");
  }

  getIcon(): string {
    return "zap";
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
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    this.root.render(
      <React.StrictMode>
        <QuickActionsApp
          app={this.app}
          host={this.host}
          index={this.host.index}
          settings={this.host.settings}
          obsidianLocale={locale}
        />
      </React.StrictMode>
    );
  }
}
