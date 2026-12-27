import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  getLanguage,
  Notice,
  PluginSettingTab,
  type App,
  type Plugin,
} from "obsidian";
import {
  ART_DECO_DARK_PALETTE,
  CAMPAIGN_ACCENT_SWATCHES,
  PARCHMENT_LIGHT_PALETTE,
} from "../data/themes";
import type {
  HubSettings,
  NotebookLmFormat,
  ThemePreset,
  ViewMode,
} from "../data/types";
import {
  resolveLanguage,
  t as translate,
  type LanguageSetting,
  type TranslationKey,
} from "../i18n/index";
import { hasDemoCampaigns } from "../services/demoGenerator";
import type { HubPluginApi } from "./HubContext";

type SettingsTabId =
  | "general"
  | "appearance"
  | "folders"
  | "integrations"
  | "notebooklm"
  | "demo";

const SETTINGS_TABS: SettingsTabId[] = [
  "general",
  "appearance",
  "folders",
  "integrations",
  "notebooklm",
  "demo",
];

interface SettingsAppProps {
  app: App;
  host: HubPluginApi;
  obsidianLocale: string;
}

const SettingsApp: React.FC<SettingsAppProps> = ({
  app,
  host,
  obsidianLocale,
}) => {
  const [settings, setSettings] = useState<HubSettings>(host.settings);
  const [activeTab, setActiveTab] = useState<SettingsTabId>("general");
  const [demoInstalled, setDemoInstalled] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    "generate" | "remove" | null
  >(null);
  const [busyDemo, setBusyDemo] = useState(false);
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

  useEffect(() => {
    void hasDemoCampaigns(app, settings).then(setDemoInstalled);
  }, [app, settings]);

  const patchSetting = useCallback(
    async (patch: Partial<HubSettings>) => {
      const next = { ...settings, ...patch };
      setSettings(next);
      await host.saveSettings(patch);
    },
    [host, settings]
  );

  const handleGenerateDemo = useCallback(async () => {
    if (confirmAction !== "generate") {
      setConfirmAction("generate");
      return;
    }
    setConfirmAction(null);
    setBusyDemo(true);
    try {
      const count = await host.generateDemo();
      await host.refreshIndex();
      setDemoInstalled(true);
      new Notice(t("settings.demoGeneratedNotice", { count }));
    } finally {
      setBusyDemo(false);
    }
  }, [confirmAction, host, t]);

  const handleRemoveDemo = useCallback(async () => {
    if (confirmAction !== "remove") {
      setConfirmAction("remove");
      return;
    }
    setConfirmAction(null);
    setBusyDemo(true);
    try {
      const count = await host.removeDemo();
      await host.refreshIndex();
      setDemoInstalled(false);
      new Notice(t("settings.demoRemovedNotice", { count }));
    } finally {
      setBusyDemo(false);
    }
  }, [confirmAction, host, t]);

  const isListMode = settings.settingsLayout === "list";
  const showSection = (id: SettingsTabId): boolean =>
    isListMode || activeTab === id;

  const idx = host.index;
  const settingsRootClass = [
    "rvh-settings-root",
    settings.themePreset === "parchment"
      ? "rvh-theme-parchment"
      : "rvh-theme-native",
    isDark ? "rvh-dark" : "rvh-light",
  ].join(" ");

  return (
    <div className={settingsRootClass}>
      <div className="rvh-settings-header">
        <div>
          <h2>{t("settings.title")}</h2>
          <p className="rvh-settings-sub">
            {t("settings.vaultStatsDetail", {
              campaigns: idx.campaigns.length,
              sessions: idx.sessions.length,
              npcs: idx.npcs.length,
              locations: idx.locations.length,
              pcs: idx.pcs.length,
              monsters: idx.monsters.length,
            })}
          </p>
        </div>

        <div className="rvh-segmented">
          <button
            type="button"
            className={
              !isListMode ? "rvh-seg-btn rvh-seg-btn--active" : "rvh-seg-btn"
            }
            onClick={() => void patchSetting({ settingsLayout: "tabs" })}
          >
            {t("settings.modeTabs")}
          </button>
          <button
            type="button"
            className={
              isListMode ? "rvh-seg-btn rvh-seg-btn--active" : "rvh-seg-btn"
            }
            onClick={() => void patchSetting({ settingsLayout: "list" })}
          >
            {t("settings.modeList")}
          </button>
        </div>
      </div>

      {!isListMode && (
        <nav className="rvh-settings-tabs">
          {SETTINGS_TABS.map((tabId) => (
            <button
              key={tabId}
              type="button"
              className={
                activeTab === tabId
                  ? "rvh-settings-tab rvh-settings-tab--active"
                  : "rvh-settings-tab"
              }
              onClick={() => {
                setActiveTab(tabId);
                setConfirmAction(null);
              }}
            >
              {t(`settings.tab.${tabId}`)}
            </button>
          ))}
        </nav>
      )}

      <div className="rvh-settings-sections">
        {showSection("general") && (
          <section className="rvh-settings-card">
            <h3>{t("settings.tab.general")}</h3>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.language.label")}</strong>
                <span>{t("settings.language.desc")}</span>
              </div>
              <select
                value={settings.language}
                onChange={(e) =>
                  void patchSetting({
                    language: e.target.value as LanguageSetting,
                  })
                }
              >
                <option value="auto">{t("settings.language.auto")}</option>
                <option value="pt-BR">Português (BR)</option>
                <option value="en">English</option>
              </select>
            </div>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.openOnStartup.label")}</strong>
                <span>{t("settings.openOnStartup.desc")}</span>
              </div>
              <input
                type="checkbox"
                checked={settings.openOnStartup}
                onChange={(e) =>
                  void patchSetting({ openOnStartup: e.target.checked })
                }
              />
            </div>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.defaultViewMode.label")}</strong>
                <span>{t("settings.defaultViewMode.desc")}</span>
              </div>
              <select
                value={settings.viewMode}
                onChange={(e) =>
                  void patchSetting({ viewMode: e.target.value as ViewMode })
                }
              >
                <option value="poster">{t("workspace.viewPoster")}</option>
                <option value="cards">{t("workspace.viewCards")}</option>
                <option value="list">{t("workspace.viewList")}</option>
              </select>
            </div>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.tabletopLayout.label")}</strong>
                <span>{t("settings.tabletopLayout.desc")}</span>
              </div>
              <button
                type="button"
                className="rvh-btn rvh-btn--primary rvh-btn--sm"
                onClick={() => void host.setupTabletopLayout()}
              >
                {t("settings.tabletopLayout.button")}
              </button>
            </div>
          </section>
        )}

        {showSection("appearance") && (
          <section className="rvh-settings-card">
            <h3>{t("settings.tab.appearance")}</h3>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.themePreset.label")}</strong>
                <span>{t("settings.themePreset.desc")}</span>
              </div>
              <select
                value={settings.themePreset}
                onChange={(e) =>
                  void patchSetting({
                    themePreset: e.target.value as ThemePreset,
                  })
                }
              >
                <option value="parchment">
                  {t("settings.themePreset.parchment")}
                </option>
                <option value="native">
                  {t("settings.themePreset.native")}
                </option>
              </select>
            </div>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.dynamicTheme.label")}</strong>
                <span>{t("settings.dynamicTheme.desc")}</span>
              </div>
              <input
                type="checkbox"
                checked={settings.dynamicCampaignTheme}
                onChange={(e) =>
                  void patchSetting({ dynamicCampaignTheme: e.target.checked })
                }
              />
            </div>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>
                  {t("settings.cardWidth.label")}: {settings.cardWidth}px
                </strong>
                <span>{t("settings.cardWidth.desc")}</span>
              </div>
              <input
                type="range"
                min={150}
                max={300}
                step={10}
                value={settings.cardWidth}
                onChange={(e) =>
                  void patchSetting({ cardWidth: Number(e.target.value) })
                }
              />
            </div>

            {/* Live Palette Preview */}
            <div className="rvh-palette-preview-box">
              <span className="rvh-palette-preview-title">
                {t("settings.palettePreview")}
              </span>
              <div className="rvh-palette-cards">
                {[PARCHMENT_LIGHT_PALETTE, ART_DECO_DARK_PALETTE].map((pal) => (
                  <div
                    key={pal.name}
                    className="rvh-palette-sample"
                    style={{
                      backgroundColor: pal.bgPrimary,
                      color: pal.textPrimary,
                      borderColor: pal.border,
                    }}
                  >
                    <div
                      className="rvh-palette-sample-bar"
                      style={{ backgroundColor: pal.accent }}
                    />
                    <strong>{pal.name}</strong>
                    <span style={{ color: pal.textMuted }}>
                      {pal.bgPrimary} · {pal.accent}
                    </span>
                  </div>
                ))}
              </div>
              <div className="rvh-swatch-strip">
                {CAMPAIGN_ACCENT_SWATCHES.map((s) => (
                  <span
                    key={s.hex}
                    className="rvh-swatch-chip"
                    style={{ backgroundColor: s.hex }}
                    title={`${s.name} (${s.hex})`}
                  />
                ))}
              </div>
            </div>
          </section>
        )}

        {showSection("folders") && (
          <section className="rvh-settings-card">
            <h3>{t("settings.tab.folders")}</h3>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.campaignsFolder.label")}</strong>
                <span>{t("settings.campaignsFolder.desc")}</span>
              </div>
              <input
                type="text"
                value={settings.campaignsFolder}
                onChange={(e) =>
                  void patchSetting({ campaignsFolder: e.target.value })
                }
              />
            </div>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.supplementsFolder.label")}</strong>
                <span>{t("settings.supplementsFolder.desc")}</span>
              </div>
              <input
                type="text"
                value={settings.supplementsFolder}
                onChange={(e) =>
                  void patchSetting({ supplementsFolder: e.target.value })
                }
              />
            </div>

            <div className="rvh-info-banner">{t("settings.schemaHint")}</div>
          </section>
        )}

        {showSection("integrations") && (
          <section className="rvh-settings-card">
            <h3>{t("settings.tab.integrations")}</h3>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.sheetSidecar.label")}</strong>
                <span>{t("settings.sheetSidecar.desc")}</span>
              </div>
              <input
                type="checkbox"
                checked={settings.enableSheetSidecarRead}
                onChange={(e) =>
                  void patchSetting({
                    enableSheetSidecarRead: e.target.checked,
                  })
                }
              />
            </div>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.sheetFolder.label")}</strong>
                <span>{t("settings.sheetFolder.desc")}</span>
              </div>
              <input
                type="text"
                value={settings.sheetDataFolder}
                onChange={(e) =>
                  void patchSetting({ sheetDataFolder: e.target.value })
                }
              />
            </div>
          </section>
        )}

        {showSection("notebooklm") && (
          <section className="rvh-settings-card">
            <h3>{t("settings.tab.notebooklm")}</h3>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.nlmFolder.label")}</strong>
                <span>{t("settings.nlmFolder.desc")}</span>
              </div>
              <input
                type="text"
                value={settings.notebookLmExportFolder}
                onChange={(e) =>
                  void patchSetting({
                    notebookLmExportFolder: e.target.value,
                  })
                }
              />
            </div>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.nlmBatch.label")}</strong>
                <span>{t("settings.nlmBatch.desc")}</span>
              </div>
              <input
                type="number"
                min={1}
                max={50}
                value={settings.notebookLmSessionBatchSize}
                onChange={(e) =>
                  void patchSetting({
                    notebookLmSessionBatchSize: Number(e.target.value) || 10,
                  })
                }
              />
            </div>

            <div className="rvh-setting-row">
              <div className="rvh-setting-info">
                <strong>{t("settings.nlmFormat.label")}</strong>
                <span>{t("settings.nlmFormat.desc")}</span>
              </div>
              <select
                value={settings.notebookLmFormat}
                onChange={(e) =>
                  void patchSetting({
                    notebookLmFormat: e.target.value as NotebookLmFormat,
                  })
                }
              >
                <option value="md">{t("format.markdown")}</option>
                <option value="txt">{t("format.plainText")}</option>
              </select>
            </div>
          </section>
        )}

        {showSection("demo") && (
          <section className="rvh-settings-card">
            <h3>{t("settings.demoTitle")}</h3>
            <p className="rvh-settings-desc">{t("settings.demoDesc")}</p>

            <div className="rvh-demo-status-pill">
              {demoInstalled
                ? t("settings.demoStatusPresent")
                : t("settings.demoStatusAbsent")}
            </div>

            <div className="rvh-demo-actions">
              <button
                type="button"
                className="rvh-btn rvh-btn--primary"
                disabled={busyDemo}
                onClick={() => void handleGenerateDemo()}
              >
                {confirmAction === "generate"
                  ? t("settings.demoConfirmGenerate")
                  : t("action.generateDemo")}
              </button>

              {demoInstalled && (
                <button
                  type="button"
                  className="rvh-btn rvh-btn--danger"
                  disabled={busyDemo}
                  onClick={() => void handleRemoveDemo()}
                >
                  {confirmAction === "remove"
                    ? t("settings.demoConfirmRemove")
                    : t("action.removeDemo")}
                </button>
              )}

              {confirmAction && (
                <button
                  type="button"
                  className="rvh-btn rvh-btn--ghost"
                  onClick={() => setConfirmAction(null)}
                >
                  {t("action.cancel")}
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export class RpgVaultSettingsTab extends PluginSettingTab {
  private readonly host: HubPluginApi;
  private root: Root | null = null;

  constructor(app: App, plugin: Plugin & HubPluginApi) {
    super(app, plugin);
    this.host = plugin;
  }

  display(): void {
    this.containerEl.empty();
    this.root?.unmount();
    const mount = this.containerEl.createDiv({ cls: "rvh-settings-mount" });
    this.root = createRoot(mount);
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    this.root.render(
      <React.StrictMode>
        <SettingsApp
          app={this.app}
          host={this.host}
          obsidianLocale={locale}
        />
      </React.StrictMode>
    );
  }

  hide(): void {
    if (this.root) {
      this.root.unmount();
      this.root = null;
    }
  }
}
