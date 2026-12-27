import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getLanguage, Modal, type App } from "obsidian";
import type { AnyEntityRecord, CampaignRecord, EntityType } from "../data/types";
import {
  resolveLanguage,
  t as translate,
  type TranslationKey,
} from "../i18n/index";
import { resolveVaultImageSrc } from "../services/vaultScanner";
import { CreateEntityModal } from "./CreateEntityModal";
import {
  HubProvider,
  type HubContextValue,
  type HubPluginApi,
} from "./HubContext";
import { ImageOrganizerModal } from "./ImageOrganizerModal";
import { NotebookLmModal } from "./NotebookLmModal";

export type StandaloneModalKind =
  | { kind: "create"; defaultType?: EntityType; campaignSlug?: string }
  | { kind: "image-organizer"; campaignSlug?: string }
  | { kind: "notebooklm"; campaignSlug?: string };

interface StandaloneModalBridgeProps {
  app: App;
  plugin: HubPluginApi;
  obsidianLocale: string;
  spec: StandaloneModalKind;
  onClose: () => void;
}

const StandaloneModalBridge: React.FC<StandaloneModalBridgeProps> = ({
  app,
  plugin,
  obsidianLocale,
  spec,
  onClose,
}) => {
  const [isDark, setIsDark] = useState<boolean>(() =>
    document.body.classList.contains("theme-dark")
  );
  const [, setTick] = useState(0);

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

  const settings = plugin.settings;
  const index = plugin.index;

  const lang = useMemo(
    () => resolveLanguage(settings.language, obsidianLocale),
    [settings.language, obsidianLocale]
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(lang, key, params),
    [lang]
  );

  const openNote = useCallback(
    async (path: string) => {
      await app.workspace.openLinkText(path, "", false);
    },
    [app]
  );

  const refresh = useCallback(async () => {
    await plugin.refreshIndex();
    setTick((n) => n + 1);
  }, [plugin]);

  const updateSettings = useCallback(
    async (patch: Partial<typeof settings>) => {
      await plugin.saveSettings(patch);
      setTick((n) => n + 1);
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
      void app.workspace.openLinkText(entity.path, "", false);
    },
    [app]
  );

  const openEntityByPath = useCallback(
    (path: string): boolean => {
      if (index.byPath[path]) {
        void app.workspace.openLinkText(path, "", false);
        return true;
      }
      return false;
    },
    [app, index.byPath]
  );

  const openEntityByName = useCallback((): boolean => false, []);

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

  const resolvedCampaign: CampaignRecord | undefined = useMemo(() => {
    const slug = spec.campaignSlug ?? settings.lastActiveCampaignSlug;
    if (slug) {
      const found = index.campaigns.find((c) => c.slug === slug);
      if (found) return found;
    }
    return index.campaigns[0];
  }, [spec.campaignSlug, settings.lastActiveCampaignSlug, index.campaigns]);

  const rootClasses = [
    "rvh-root",
    "rvh-standalone-modal-root",
    settings.themePreset === "parchment"
      ? "rvh-theme-parchment"
      : "rvh-theme-native",
    isDark ? "rvh-dark" : "rvh-light",
  ].join(" ");

  return (
    <HubProvider value={contextValue}>
      <div className={rootClasses}>
        {spec.kind === "create" ? (
          <CreateEntityModal
            campaign={resolvedCampaign}
            initialType={spec.defaultType}
            embedded
            onClose={onClose}
          />
        ) : spec.kind === "image-organizer" ? (
          <ImageOrganizerModal
            initialCampaign={resolvedCampaign}
            embedded
            onClose={onClose}
          />
        ) : (
          <NotebookLmModal
            initialCampaign={resolvedCampaign}
            embedded
            onClose={onClose}
          />
        )}
      </div>
    </HubProvider>
  );
};

export class RpgStandaloneModal extends Modal {
  private readonly host: HubPluginApi;
  private readonly spec: StandaloneModalKind;
  private root: Root | null = null;

  constructor(app: App, host: HubPluginApi, spec: StandaloneModalKind) {
    super(app);
    this.host = host;
    this.spec = spec;
  }

  onOpen(): void {
    this.modalEl.addClass("rvh-obsidian-modal");
    this.modalEl
      .querySelectorAll(".modal-close-button, .modal-header-button, .modal-header")
      .forEach((el) => {
        if (el instanceof HTMLElement) {
          el.style.display = "none";
        }
      });
    this.contentEl.empty();
    this.contentEl.addClass("rvh-obsidian-modal-content");
    this.root = createRoot(this.contentEl);
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    this.root.render(
      <React.StrictMode>
        <StandaloneModalBridge
          app={this.app}
          plugin={this.host}
          obsidianLocale={locale}
          spec={this.spec}
          onClose={() => this.close()}
        />
      </React.StrictMode>
    );
  }

  onClose(): void {
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
    this.contentEl.empty();
  }
}
