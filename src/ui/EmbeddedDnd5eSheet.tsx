import React, { useEffect, useRef, useState } from "react";
import { Component, MarkdownRenderer, type App } from "obsidian";

export interface EmbeddedDnd5eSheetProps {
  app: App;
  pcPath: string;
  characterId: string;
  refreshNonce?: number;
  loadingLabel: string;
  errorLabel: string;
}

/**
 * Clean host wrapper that mounts `automated-dnd-character-sheet`'s native
 * `dnd5e-character-v2` MarkdownCodeBlockProcessor inside our CharacterSheetsView.
 *
 * Lifecycle guarantee: every PC switch or unmount calls `child.unload()`,
 * triggering the external plugin's `MarkdownRenderChild.onunload()` -> `releaseSheet()`
 * so pending edits flush safely without leaving dangling sessions.
 */
const CONTAINER_ARIA_SELECTOR = [
  "section[aria-label]",
  "article[aria-label]",
  "main[aria-label]",
  "div[aria-label]",
  "nav[aria-label]",
  "aside[aria-label]",
  "header[aria-label]",
  "footer[aria-label]",
].join(", ");

const INTERACTIVE_ROLES = new Set([
  "button",
  "link",
  "tab",
  "switch",
  "checkbox",
  "radio",
  "menuitem",
  "option",
  "slider",
  "spinbutton",
  "textbox",
  "combobox",
]);

function stripContainerTooltipAriaLabels(root: HTMLElement): void {
  const nodes = root.querySelectorAll<HTMLElement>(CONTAINER_ARIA_SELECTOR);
  for (const el of Array.from(nodes)) {
    const role = el.getAttribute("role")?.toLowerCase();
    if (role && INTERACTIVE_ROLES.has(role)) continue;
    if (el.hasAttribute("tabindex") && el.getAttribute("tabindex") !== "-1") {
      continue;
    }
    el.removeAttribute("aria-label");
  }
}

export const EmbeddedDnd5eSheet: React.FC<EmbeddedDnd5eSheetProps> = ({
  app,
  pcPath,
  characterId,
  refreshNonce = 0,
  loadingLabel,
  errorLabel,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [mounting, setMounting] = useState<boolean>(true);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    const child = new Component();
    child.load();

    // Obsidian converts every `aria-label` (even on landmark containers like
    // `<section aria-label="Cassandra character sheet">`) into a floating black
    // hover tooltip. Strip container-level aria-labels while keeping real button
    // and input labels intact.
    const observer = new MutationObserver(() => {
      stripContainerTooltipAriaLabels(host);
    });
    observer.observe(host, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-label"],
    });

    setMounting(true);
    setRenderError(null);
    host.replaceChildren();

    const mountSheet = async (): Promise<void> => {
      try {
        await MarkdownRenderer.render(
          app,
          "```dnd5e-character-v2\n```",
          host,
          pcPath,
          child
        );
        if (!cancelled) {
          stripContainerTooltipAriaLabels(host);
          setMounting(false);
        }
      } catch (err) {
        if (!cancelled) {
          setMounting(false);
          setRenderError(err instanceof Error ? err.message : errorLabel);
        }
      }
    };

    void mountSheet();

    return () => {
      cancelled = true;
      observer.disconnect();
      child.unload();
      host.replaceChildren();
    };
  }, [app, pcPath, characterId, refreshNonce, errorLabel]);

  return (
    <div className="rvh-sheet-embedded-frame">
      {mounting && (
        <div className="rvh-sheet-embedded-loading" role="status">
          {loadingLabel}
        </div>
      )}
      {renderError && (
        <div className="rvh-sheet-embedded-error" role="alert">
          {errorLabel}: {renderError}
        </div>
      )}
      <div
        ref={hostRef}
        className="rvh-sheet-embedded-host markdown-rendered"
      />
    </div>
  );
};
