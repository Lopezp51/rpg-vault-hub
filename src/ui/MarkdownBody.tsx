import React, { useEffect, useRef } from "react";
import { Component, MarkdownRenderer } from "obsidian";
import { useHub } from "./HubContext";

interface MarkdownBodyProps {
  markdown: string;
  sourcePath: string;
  className?: string;
  onInternalLinkClick?: (target: string) => boolean | void;
}

export const MarkdownBody: React.FC<MarkdownBodyProps> = ({
  markdown,
  sourcePath,
  className,
  onInternalLinkClick,
}) => {
  const { app, openEntityByName, openNote } = useHub();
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
  }, [app, markdown, sourcePath, onInternalLinkClick, openEntityByName, openNote]);

  return (
    <div
      ref={containerRef}
      className={className ? `rvh-markdown markdown-rendered ${className}` : "rvh-markdown markdown-rendered"}
    />
  );
};
