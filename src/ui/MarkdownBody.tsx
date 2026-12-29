import React, { useEffect, useRef } from "react";
import { Component, MarkdownRenderer } from "obsidian";
import { useHub } from "./HubContext";

interface MarkdownBodyProps {
  markdown: string;
  sourcePath: string;
  className?: string;
  onInternalLinkClick?: (target: string) => boolean | void;
  enableInlineSpoilers?: boolean;
}

const INLINE_SPOILER_RE = /\|\|([^|\r\n]+?)\|\|/g;

function hydrateInlineSpoilers(root: HTMLElement, spoilerTitle: string): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    const parent = node.parentElement;
    if (
      parent &&
      !parent.closest("code, pre, a, button.rvh-inline-spoiler") &&
      node.nodeValue &&
      node.nodeValue.includes("||")
    ) {
      textNodes.push(node as Text);
    }
    node = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const raw = textNode.nodeValue ?? "";
    INLINE_SPOILER_RE.lastIndex = 0;
    if (!INLINE_SPOILER_RE.test(raw)) continue;

    const frag = document.createDocumentFragment();
    let lastIndex = 0;
    INLINE_SPOILER_RE.lastIndex = 0;
    let match: RegExpExecArray | null = null;
    while ((match = INLINE_SPOILER_RE.exec(raw)) !== null) {
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(raw.slice(lastIndex, match.index)));
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rvh-inline-spoiler";
      btn.setAttribute("data-revealed", "false");
      btn.setAttribute("aria-pressed", "false");
      btn.title = spoilerTitle;
      btn.textContent = match[1];
      btn.addEventListener("click", (evt) => {
        evt.preventDefault();
        evt.stopPropagation();
        const isRevealed = btn.getAttribute("data-revealed") === "true";
        const next = isRevealed ? "false" : "true";
        btn.setAttribute("data-revealed", next);
        btn.setAttribute("aria-pressed", next);
      });
      frag.appendChild(btn);
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < raw.length) {
      frag.appendChild(document.createTextNode(raw.slice(lastIndex)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}

export const MarkdownBody: React.FC<MarkdownBodyProps> = ({
  markdown,
  sourcePath,
  className,
  onInternalLinkClick,
  enableInlineSpoilers = true,
}) => {
  const { app, openEntityByName, openNote, t } = useHub();
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // Clear previous DOM nodes safely (never innerHTML)
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }

    const component = new Component();
    component.load();

    let cancelled = false;
    void MarkdownRenderer.render(app, markdown, el, sourcePath, component).then(() => {
      if (cancelled) return;
      if (enableInlineSpoilers) {
        hydrateInlineSpoilers(el, t("grimoire.spoiler.inlineLabel"));
      }
      const links = el.querySelectorAll<HTMLAnchorElement>("a.internal-link");
      links.forEach((anchor) => {
        anchor.addEventListener("click", (evt) => {
          const href = anchor.getAttribute("data-href") || anchor.getAttribute("href") || "";
          if (!href) return;
          evt.preventDefault();
          evt.stopPropagation();

          if (onInternalLinkClick) {
            const handled = onInternalLinkClick(href);
            if (handled === true) return;
          }

          const opened = openEntityByName(href);
          if (!opened) {
            const dest = app.metadataCache.getFirstLinkpathDest(href, sourcePath);
            if (dest) {
              void openNote(dest.path);
            }
          }
        });
      });
    });

    return () => {
      cancelled = true;
      component.unload();
    };
  }, [
    app,
    markdown,
    sourcePath,
    onInternalLinkClick,
    openEntityByName,
    openNote,
    enableInlineSpoilers,
    t,
  ]);

  return (
    <div
      ref={containerRef}
      className={className ? `rvh-markdown markdown-rendered ${className}` : "rvh-markdown markdown-rendered"}
    />
  );
};
