import { getLanguage, Notice, Plugin, type WorkspaceLeaf } from "obsidian";
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  resolveDefaultActiveCampaign,
  resolveDefaultSheetPc,
} from "./data/settings";
import type { EntityType, HubSettings, VaultIndex } from "./data/types";
import { resolveLanguage, t } from "./i18n/index";
import {
  generateDemoCampaigns,
  removeDemoCampaigns,
} from "./services/demoGenerator";
import { scanVaultIndex } from "./services/vaultScanner";
import {
  CHRONICLE_VIEW_TYPE,
  ChronicleView,
  NOTEBOOKS_VIEW_TYPE,
  NotebooksView,
} from "./ui/BookShelfTabView";
import {
  CHARACTER_PANE_VIEW_TYPE,
  CharacterPaneView,
} from "./ui/CharacterPaneView";
import {
  CHARACTER_SHEETS_VIEW_TYPE,
  CharacterSheetsView,
} from "./ui/CharacterSheetsView";
import type { BookViewTarget, HubViewAction } from "./ui/HubContext";
import { HUB_VIEW_TYPE, HubView, type HubViewHost } from "./ui/HubView";
import {
  QUICK_ACTIONS_VIEW_TYPE,
  QuickActionsView,
} from "./ui/QuickActionsView";
import { RpgVaultSettingsTab } from "./ui/SettingsTab";
import { RpgStandaloneModal } from "./ui/StandaloneModals";

function createEmptyIndex(): VaultIndex {
  return {
    campaigns: [],
    sessions: [],
    npcs: [],
    pcs: [],
    locations: [],
    lore: [],
    items: [],
    monsters: [],
    byPath: {},
    byName: {},
    backlinksByPath: {},
    indexedAt: 0,
  };
}

interface ObsidianAppWithSetting {
  setting?: {
    open?: () => void;
    openTabById?: (id: string) => void;
  };
}

interface ExpandableSplit {
  collapsed?: boolean;
  expand?: () => void;
}

interface LeafWithHeaderRefresh extends WorkspaceLeaf {
  updateHeader?: () => void;
}

const OWNED_VIEW_TYPES = new Set<string>([
  HUB_VIEW_TYPE,
  NOTEBOOKS_VIEW_TYPE,
  CHRONICLE_VIEW_TYPE,
  CHARACTER_SHEETS_VIEW_TYPE,
  CHARACTER_PANE_VIEW_TYPE,
  QUICK_ACTIONS_VIEW_TYPE,
]);

export default class RpgVaultHubPlugin extends Plugin implements HubViewHost {
  settings: HubSettings = { ...DEFAULT_SETTINGS };
  index: VaultIndex = createEmptyIndex();

  private listeners = new Set<() => void>();
  private ttrpgStateListeners = new Set<
    (sheetPath: string, sourceId: string) => void
  >();
  private ttrpgNotifyTimers = new Map<string, number>();
  private refreshTimer: number | null = null;
  private hydrateTimers: number[] = [];

  private getCurrentLang() {
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    return resolveLanguage(this.settings.language, locale);
  }

  async onload(): Promise<void> {
    await this.loadSettings();

    const lang = this.getCurrentLang();

    this.registerView(HUB_VIEW_TYPE, (leaf: WorkspaceLeaf) => {
      return new HubView(leaf, this);
    });

    this.registerView(NOTEBOOKS_VIEW_TYPE, (leaf: WorkspaceLeaf) => {
      return new NotebooksView(leaf, this);
    });

    this.registerView(CHRONICLE_VIEW_TYPE, (leaf: WorkspaceLeaf) => {
      return new ChronicleView(leaf, this);
    });

    this.registerView(CHARACTER_SHEETS_VIEW_TYPE, (leaf: WorkspaceLeaf) => {
      return new CharacterSheetsView(leaf, this);
    });

    this.registerView(CHARACTER_PANE_VIEW_TYPE, (leaf: WorkspaceLeaf) => {
      return new CharacterPaneView(leaf, this);
    });

    this.registerView(QUICK_ACTIONS_VIEW_TYPE, (leaf: WorkspaceLeaf) => {
      return new QuickActionsView(leaf, this);
    });

    this.addRibbonIcon("dices", t(lang, "command.openHub"), () => {
      void this.activateHubView();
    });

    this.addRibbonIcon("book-marked", t(lang, "command.openNotebooks"), () => {
      void this.activateNotebooksView();
    });

    this.addRibbonIcon("feather", t(lang, "command.openChronicle"), () => {
      void this.activateChronicleView();
    });

    this.addRibbonIcon("shield", t(lang, "command.openSheets"), () => {
      void this.activateSheetsView();
    });

    this.addCommand({
      id: "open-rpg-vault-hub",
      name: t(lang, "command.openHub"),
      callback: () => {
        void this.activateHubView("open-hub");
      },
    });

    this.addCommand({
      id: "open-notebooks",
      name: t(lang, "command.openNotebooks"),
      callback: () => {
        void this.activateNotebooksView();
      },
    });

    this.addCommand({
      id: "open-chronicle",
      name: t(lang, "command.openChronicle"),
      callback: () => {
        void this.activateChronicleView();
      },
    });

    this.addCommand({
      id: "open-character-sheets",
      name: t(lang, "command.openSheets"),
      callback: () => {
        void this.activateSheetsView();
      },
    });

    this.addCommand({
      id: "open-character-backpack",
      name: t(lang, "command.openBackpack"),
      callback: () => {
        this.openBackpackModal();
      },
    });

    this.addCommand({
      id: "navigate-back",
      name: t(lang, "command.navigateBack"),
      callback: () => {
        this.triggerHubNavigation("navigate-back");
      },
    });

    this.addCommand({
      id: "navigate-forward",
      name: t(lang, "command.navigateForward"),
      callback: () => {
        this.triggerHubNavigation("navigate-forward");
      },
    });

    this.addCommand({
      id: "setup-tabletop-layout",
      name: t(lang, "command.setupTabletopLayout"),
      callback: () => {
        void this.setupTabletopLayout();
      },
    });

    this.addCommand({
      id: "open-character-pane",
      name: t(lang, "command.openCharacterPane"),
      callback: () => {
        void this.activateCharacterPane();
      },
    });

    this.addCommand({
      id: "open-quick-actions",
      name: t(lang, "command.openQuickActions"),
      callback: () => {
        void this.activateQuickActionsPane();
      },
    });

    this.addCommand({
      id: "organize-image",
      name: t(lang, "command.organizeImage"),
      callback: () => {
        this.openImageOrganizerModal();
      },
    });

    this.addCommand({
      id: "create-rpg-entity",
      name: t(lang, "command.createEntity"),
      callback: () => {
        this.openCreateEntityModal();
      },
    });

    this.addCommand({
      id: "export-notebooklm",
      name: t(lang, "command.exportNotebookLm"),
      callback: () => {
        this.openNotebookLmModal();
      },
    });

    this.addCommand({
      id: "generate-demo-campaigns",
      name: t(lang, "command.generateDemo"),
      callback: async () => {
        const count = await this.generateDemo();
        await this.refreshIndex();
        new Notice(t(this.getCurrentLang(), "settings.demoGeneratedNotice", { count }));
      },
    });

    this.addSettingTab(new RpgVaultSettingsTab(this.app, this));

    // Reactive vault & metadata listeners (debounced)
    const schedule = (): void => this.scheduleRefresh();
    this.registerEvent(this.app.metadataCache.on("changed", schedule));
    this.registerEvent(this.app.vault.on("create", schedule));
    this.registerEvent(this.app.vault.on("delete", schedule));
    this.registerEvent(this.app.vault.on("rename", schedule));

    this.app.workspace.onLayoutReady(() => {
      void this.hydrateDeferredOwnedLeaves();
      // Hot plugin reloads (e.g. BRAT / dev reload) defer inactive leaves just after onload()
      for (const delay of [120, 500]) {
        const id = window.setTimeout(() => {
          void this.hydrateDeferredOwnedLeaves();
        }, delay);
        this.hydrateTimers.push(id);
      }
      void this.refreshIndex().then(() => {
        if (this.settings.openOnStartup) {
          void this.activateHubView();
        }
      });
    });
  }

  /**
   * Hydrates any background/deferred leaves belonging to this plugin so their
   * native Obsidian tab icons and localized titles render immediately instead
   * of showing Obsidian's deferred ghost icon + raw internal view ID.
   */
  private async hydrateDeferredOwnedLeaves(): Promise<void> {
    const deferredLeaves: WorkspaceLeaf[] = [];
    this.app.workspace.iterateAllLeaves((leaf) => {
      const stateType = leaf.getViewState()?.type;
      if (!stateType || !OWNED_VIEW_TYPES.has(stateType)) return;
      if (leaf.isDeferred && typeof leaf.loadIfDeferred === "function") {
        deferredLeaves.push(leaf);
      }
    });
    for (const leaf of deferredLeaves) {
      try {
        await leaf.loadIfDeferred();
        (leaf as LeafWithHeaderRefresh).updateHeader?.();
      } catch {
        // Ignore if leaf detached concurrently
      }
    }
  }

  onunload(): void {
    // Never call detachLeavesOfType here (Obsidian guideline)
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
      this.refreshTimer = null;
    }
    for (const id of this.hydrateTimers) {
      window.clearTimeout(id);
    }
    this.hydrateTimers = [];
    for (const timer of this.ttrpgNotifyTimers.values()) {
      window.clearTimeout(timer);
    }
    this.ttrpgNotifyTimers.clear();
    this.listeners.clear();
    this.ttrpgStateListeners.clear();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  notifyTtrpgStateChanged(sheetPath: string, sourceId: string): void {
    if (!sheetPath) return;
    const prev = this.ttrpgNotifyTimers.get(sheetPath);
    if (prev !== undefined) {
      window.clearTimeout(prev);
    }
    const timer = window.setTimeout(() => {
      this.ttrpgNotifyTimers.delete(sheetPath);
      for (const listener of this.ttrpgStateListeners) {
        listener(sheetPath, sourceId);
      }
    }, 90);
    this.ttrpgNotifyTimers.set(sheetPath, timer);
  }

  subscribeTtrpgState(
    listener: (sheetPath: string, sourceId: string) => void
  ): () => void {
    this.ttrpgStateListeners.add(listener);
    return () => {
      this.ttrpgStateListeners.delete(listener);
    };
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) {
      window.clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      void this.refreshIndex();
    }, 300);
  }

  async loadSettings(): Promise<void> {
    const raw: unknown = await this.loadData();
    this.settings = normalizeSettings(raw);
  }

  async saveSettings(patch: Partial<HubSettings>): Promise<void> {
    this.settings = normalizeSettings({ ...this.settings, ...patch });
    await this.saveData(this.settings);
    this.notifyListeners();
    if (
      patch.campaignsFolder !== undefined ||
      patch.supplementsFolder !== undefined ||
      patch.enableSheetSidecarRead !== undefined ||
      patch.sheetDataFolder !== undefined
    ) {
      await this.refreshIndex();
    }
  }

  async refreshIndex(): Promise<VaultIndex> {
    this.index = await scanVaultIndex(this.app, this.settings);
    this.notifyListeners();
    return this.index;
  }

  async generateDemo(): Promise<number> {
    return generateDemoCampaigns(this.app, this.settings);
  }

  async removeDemo(): Promise<number> {
    return removeDemoCampaigns(this.app, this.settings);
  }

  openSettingsTab(): void {
    const appWithSetting = this.app as unknown as ObsidianAppWithSetting;
    appWithSetting.setting?.open?.();
    appWithSetting.setting?.openTabById?.(this.manifest.id);
  }

  private triggerHubNavigation(
    action: "navigate-back" | "navigate-forward"
  ): void {
    const dir = action === "navigate-back" ? "back" : "forward";

    const activeNotebooks =
      this.app.workspace.getActiveViewOfType(NotebooksView);
    if (activeNotebooks) {
      activeNotebooks.triggerNavigation(dir);
      return;
    }

    const activeChronicle =
      this.app.workspace.getActiveViewOfType(ChronicleView);
    if (activeChronicle) {
      activeChronicle.triggerNavigation(dir);
      return;
    }

    const activeHub = this.app.workspace.getActiveViewOfType(HubView);
    if (activeHub) {
      activeHub.triggerAction(action);
      return;
    }

    const leaf = this.app.workspace.getLeavesOfType(HUB_VIEW_TYPE)[0];
    if (leaf && leaf.view instanceof HubView) {
      leaf.view.triggerAction(action);
    }
  }

  async activateHubView(action?: HubViewAction): Promise<void> {
    if (action === "open-notebooks") {
      await this.activateNotebooksView();
      return;
    }
    if (action === "open-chronicle") {
      await this.activateChronicleView();
      return;
    }
    if (action === "open-sheets") {
      await this.activateSheetsView();
      return;
    }

    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(HUB_VIEW_TYPE)[0];

    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({
        type: HUB_VIEW_TYPE,
        active: true,
      });
    }

    await workspace.revealLeaf(leaf);

    if (action && leaf.view instanceof HubView) {
      leaf.view.triggerAction(action);
    }
  }

  async activateNotebooksView(target?: BookViewTarget): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(NOTEBOOKS_VIEW_TYPE)[0];

    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({
        type: NOTEBOOKS_VIEW_TYPE,
        active: true,
      });
    }

    await workspace.revealLeaf(leaf);

    if (target && leaf.view instanceof NotebooksView) {
      leaf.view.openTarget(target);
    }
  }

  async activateChronicleView(target?: BookViewTarget): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(CHRONICLE_VIEW_TYPE)[0];

    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({
        type: CHRONICLE_VIEW_TYPE,
        active: true,
      });
    }

    await workspace.revealLeaf(leaf);

    if (target && leaf.view instanceof ChronicleView) {
      leaf.view.openTarget(target);
    }
  }

  async activateSheetsView(pcPath?: string): Promise<void> {
    const { workspace } = this.app;
    const existingLeaves = workspace.getLeavesOfType(CHARACTER_SHEETS_VIEW_TYPE);
    let leaf = existingLeaves.find((l) => l.getRoot() === workspace.rootSplit);

    if (!leaf) {
      // Ensure new tab opens in the main center split rather than a focused sidebar
      const centerAnchor =
        workspace.getLeavesOfType(CHRONICLE_VIEW_TYPE)[0] ??
        workspace.getLeavesOfType(NOTEBOOKS_VIEW_TYPE)[0] ??
        workspace.getLeavesOfType(HUB_VIEW_TYPE)[0];
      if (centerAnchor) {
        workspace.setActiveLeaf(centerAnchor, { focus: false });
      }
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({
        type: CHARACTER_SHEETS_VIEW_TYPE,
        active: true,
        state: pcPath ? { pcPath } : undefined,
      });
    }

    await workspace.revealLeaf(leaf);

    if (pcPath && leaf.view instanceof CharacterSheetsView) {
      leaf.view.selectCharacter(pcPath);
    }
  }

  async openNotebookSplitForPc(
    pcPath: string,
    campaignSlug?: string
  ): Promise<void> {
    const { workspace } = this.app;
    const target: BookViewTarget = { pcPath, campaignSlug };
    const existingLeaf = workspace.getLeavesOfType(NOTEBOOKS_VIEW_TYPE)[0];
    const sheetsLeaf = workspace.getLeavesOfType(CHARACTER_SHEETS_VIEW_TYPE)[0];

    let leaf = existingLeaf;
    // Open a dedicated vertical split beside the sheet when Notebooks isn't open
    // or shares the exact same tab group as the sheet leaf.
    const sameParent =
      Boolean(leaf && sheetsLeaf && leaf.parent === sheetsLeaf.parent);
    if (!leaf || sameParent) {
      leaf = workspace.getLeaf("split", "vertical");
      await leaf.setViewState({
        type: NOTEBOOKS_VIEW_TYPE,
        active: true,
        state: { pcPath, campaignSlug },
      });
    }

    await workspace.revealLeaf(leaf);
    if (leaf.view instanceof NotebooksView) {
      leaf.view.openTarget(target);
    }
  }

  async activateCharacterPane(pcPath?: string): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(CHARACTER_PANE_VIEW_TYPE)[0];

    if (!leaf) {
      const rightLeaf = workspace.getRightLeaf(false);
      leaf = rightLeaf ?? workspace.getLeaf("split", "vertical");
      await leaf.setViewState({
        type: CHARACTER_PANE_VIEW_TYPE,
        active: true,
      });
    }

    const rightSplit = workspace.rightSplit as unknown as ExpandableSplit | undefined;
    if (rightSplit?.collapsed) {
      rightSplit.expand?.();
    }

    await workspace.revealLeaf(leaf);

    if (pcPath && leaf.view instanceof CharacterPaneView) {
      leaf.view.selectCharacter(pcPath);
    }
  }

  async activateQuickActionsPane(): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(QUICK_ACTIONS_VIEW_TYPE)[0];

    if (!leaf) {
      const leftLeaf = workspace.getLeftLeaf(true);
      leaf = leftLeaf ?? workspace.getLeaf("split", "vertical");
      await leaf.setViewState({
        type: QUICK_ACTIONS_VIEW_TYPE,
        active: true,
      });
    }

    const leftSplit = workspace.leftSplit as unknown as ExpandableSplit | undefined;
    if (leftSplit?.collapsed) {
      leftSplit.expand?.();
    }

    await workspace.revealLeaf(leaf);
  }

  async activateSheetsInRightSidebar(pcPath?: string): Promise<void> {
    const { workspace } = this.app;
    const existingLeaves = workspace.getLeavesOfType(CHARACTER_SHEETS_VIEW_TYPE);
    const rightSplit = workspace.rightSplit as unknown as
      | (ExpandableSplit & { children?: unknown[] })
      | undefined;

    let leaf = existingLeaves.find((l) => l.getRoot() === workspace.rightSplit);

    if (!leaf) {
      const rightLeaf = workspace.getRightLeaf(false);
      leaf = rightLeaf ?? workspace.getLeaf("split", "vertical");
      await leaf.setViewState({
        type: CHARACTER_SHEETS_VIEW_TYPE,
        active: true,
        state: pcPath ? { pcPath } : undefined,
      });
    }

    if (rightSplit?.collapsed) {
      rightSplit.expand?.();
    }

    await workspace.revealLeaf(leaf);

    if (pcPath && leaf.view instanceof CharacterSheetsView) {
      leaf.view.selectCharacter(pcPath);
    }
  }

  async setupTabletopLayout(): Promise<void> {
    const activeCampaign = resolveDefaultActiveCampaign(
      this.index.campaigns,
      this.settings.lastActiveCampaignSlug
    );
    const campaignMinePcs = activeCampaign
      ? this.index.pcs.filter(
          (pc) => pc.isMine && pc.campaignSlug === activeCampaign.slug
        )
      : [];
    const pinnedInActiveCampaign = this.settings.pinnedSheetPcPath
      ? campaignMinePcs.find(
          (pc) => pc.path === this.settings.pinnedSheetPcPath
        )
      : undefined;
    const activeSheetPc =
      pinnedInActiveCampaign ??
      campaignMinePcs[0] ??
      resolveDefaultSheetPc(this.index, this.settings);

    // 1. Sidebars: Quick Actions (left) + Character Pane & Active Character Sheet (right, expanded)
    await this.activateQuickActionsPane();
    await this.activateCharacterPane(activeSheetPc?.path);
    await this.activateSheetsInRightSidebar(activeSheetPc?.path);

    // 2. Center 4 native tabs: RPG Vault Hub | Cadernos | Crônica | Fichas
    await this.activateHubView();
    await this.activateNotebooksView();
    await this.activateChronicleView();
    await this.activateSheetsView(activeSheetPc?.path);

    // 3. Focus back on RPG Vault Hub in the center tab bar (with Sheet docked on the right)
    await this.activateHubView();
    new Notice(t(this.getCurrentLang(), "tabletopLayout.appliedNotice"));
  }

  openCreateEntityModal(defaultType?: EntityType, campaignSlug?: string): void {
    const modal = new RpgStandaloneModal(this.app, this, {
      kind: "create",
      defaultType,
      campaignSlug,
    });
    modal.open();
  }

  openImageOrganizerModal(campaignSlug?: string): void {
    const modal = new RpgStandaloneModal(this.app, this, {
      kind: "image-organizer",
      campaignSlug,
    });
    modal.open();
  }

  openNotebookLmModal(campaignSlug?: string): void {
    const modal = new RpgStandaloneModal(this.app, this, {
      kind: "notebooklm",
      campaignSlug,
    });
    modal.open();
  }

  openBackpackModal(pcPath?: string): void {
    const targetPc =
      (pcPath ? this.index.pcs.find((p) => p.path === pcPath) : undefined) ??
      resolveDefaultSheetPc(this.index, this.settings);
    if (!targetPc) {
      new Notice(t(this.getCurrentLang(), "backpack.noPcNotice"));
      return;
    }
    const modal = new RpgStandaloneModal(this.app, this, {
      kind: "backpack",
      pcPath: targetPc.path,
      campaignSlug: targetPc.campaignSlug || undefined,
    });
    modal.open();
  }
}
