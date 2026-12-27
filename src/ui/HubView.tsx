import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { getLanguage, ItemView, type WorkspaceLeaf } from "obsidian";
import type { HubSettings, VaultIndex } from "../data/types";
import { HubApp } from "./HubApp";
import type { HubPluginApi } from "./HubContext";

export const HUB_VIEW_TYPE = "rpg-vault-hub-view";

export interface HubViewHost extends HubPluginApi {
  subscribe: (listener: () => void) => () => void;
}

export class HubView extends ItemView {
  private readonly host: HubViewHost;
  private root: Root | null = null;
  private unsubscribe: (() => void) | null = null;
  private pendingAction: { kind: "create" | "notebooklm"; nonce: number } | undefined;

  constructor(leaf: WorkspaceLeaf, host: HubViewHost) {
    super(leaf);
    this.host = host;
  }

  getViewType(): string {
    return HUB_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "RPG Vault Hub";
  }

  getIcon(): string {
    return "book-open";
  }

  triggerAction(kind: "create" | "notebooklm"): void {
    this.pendingAction = { kind, nonce: Date.now() };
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
        <HubApp
          app={this.app}
          plugin={this.host}
          index={index}
          settings={settings}
          obsidianLocale={locale}
          initialAction={this.pendingAction}
        />
      </React.StrictMode>
    );
  }
}
