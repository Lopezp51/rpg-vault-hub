import React, { useEffect, useRef, useState } from "react";
import {
  Component,
  MarkdownRenderer,
  type App,
  type TAbstractFile,
  type TFile,
} from "obsidian";
import type { SheetPortraitStyle } from "../data/types";
import {
  IconCards,
  IconChevronLeft,
  IconChevronRight,
  IconExternalLink,
  IconImage,
  IconSparkles,
} from "./icons";

export interface SheetHeroBannerData {
  images: string[];
  title: string;
  subtitle?: string;
  campaignTitle?: string;
  style: SheetPortraitStyle;
  toggleStyleLabel: string;
  onToggleStyle?: () => void;
  onOpenLightbox?: (index: number) => void;
}

export interface EmbeddedTtrpgSheetProps {
  app: App;
  sheetPath: string;
  toolkitAvailable: boolean;
  hero?: SheetHeroBannerData;
  refreshNonce?: number;
  loadingLabel: string;
  errorLabel: string;
  pluginMissingBanner: string;
  openNoteLabel: string;
  onOpenSheetNote: () => void;
}

function stripFrontmatter(raw: string): string {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
}

function isVideoMediaUrl(src: string): boolean {
  return /\.(?:mp4|webm)(?:[?#]|$)/i.test(src);
}

/**
 * Renders a Markdown character sheet built with `ttrpg-ui-toolkit` live inside
 * CharacterSheetsView (works identically on Desktop and Mobile).
 *
 * Lifecycle guarantee: every PC switch, refresh, or unmount calls `child.unload()`
 * so `ttrpg-ui-toolkit` widgets cleanly release event/KV subscriptions.
 */
export const EmbeddedTtrpgSheet: React.FC<EmbeddedTtrpgSheetProps> = ({
  app,
  sheetPath,
  toolkitAvailable,
  hero,
  refreshNonce = 0,
  loadingLabel,
  errorLabel,
  pluginMissingBanner,
  openNoteLabel,
  onOpenSheetNote,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [mounting, setMounting] = useState<boolean>(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [fileRevision, setFileRevision] = useState<number>(0);
  const [activePortraitIndex, setActivePortraitIndex] = useState<number>(0);

  // Reset portrait carousel index whenever switching sheet files
  useEffect(() => {
    setActivePortraitIndex(0);
  }, [sheetPath]);

  const portraitCount = hero?.images.length ?? 0;
  const safePortraitIdx =
    portraitCount > 0 ? Math.min(activePortraitIndex, portraitCount - 1) : 0;
  const activePortraitSrc =
    portraitCount > 0 ? hero?.images[safePortraitIdx] : undefined;

  // Live reload when the underlying sheet Markdown note is modified externally
  useEffect(() => {
    let debounceTimer: number | null = null;
    const scheduleReload = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        setFileRevision((n) => n + 1);
      }, 220);
    };

    const modifyRef = app.vault.on("modify", (file: TAbstractFile) => {
      if (file.path === sheetPath) {
        scheduleReload();
      }
    });
    const metaRef = app.metadataCache.on("changed", (file: TFile) => {
      if (file.path === sheetPath) {
        scheduleReload();
      }
    });

    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      app.vault.offref(modifyRef);
      app.metadataCache.offref(metaRef);
    };
  }, [app, sheetPath]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    const child = new Component();
    child.load();

    setMounting(true);
    setRenderError(null);
    host.replaceChildren();

    const mountSheet = async (): Promise<void> => {
      try {
        const abstract = app.vault.getAbstractFileByPath(sheetPath);
        if (!abstract || !("extension" in abstract)) {
          throw new Error(sheetPath);
        }
        const raw = await app.vault.cachedRead(abstract as TFile);
        const body = stripFrontmatter(raw).trim();
        if (cancelled) return;

        await MarkdownRenderer.render(app, body, host, sheetPath, child);
        if (!cancelled) {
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
      child.unload();
      host.replaceChildren();
    };
  }, [app, sheetPath, refreshNonce, fileRevision, errorLabel]);

  const hasHeroBanner = Boolean(hero && activePortraitSrc);

  return (
    <div className="rvh-ttrpg-sheet-frame">
      {!toolkitAvailable && (
        <div className="rvh-native-sheet-banner rvh-ttrpg-sheet-banner">
          <div className="rvh-native-sheet-banner-text">
            <IconSparkles size={14} />
            <span>{pluginMissingBanner}</span>
          </div>
          <button
            type="button"
            className="rvh-btn rvh-btn--secondary rvh-btn--sm"
            onClick={onOpenSheetNote}
          >
            <IconExternalLink size={13} />
            <span>{openNoteLabel}</span>
          </button>
        </div>
      )}

      {hasHeroBanner && hero && activePortraitSrc && hero.style === "compact" && (
        /* Option 2: Compact Editorial Portrait + Identity Card */
        <section className="rvh-sheet-hero-compact">
          <div className="rvh-sheet-hero-compact-thumb">
            <button
              type="button"
              className="rvh-sheet-hero-image-btn"
              onClick={() => hero.onOpenLightbox?.(safePortraitIdx)}
              aria-label={hero.title}
            >
              {isVideoMediaUrl(activePortraitSrc) ? (
                <video
                  key={activePortraitSrc}
                  src={activePortraitSrc}
                  className="rvh-sheet-hero-img rvh-sheet-hero-video"
                  preload="auto"
                  autoPlay
                  loop
                  muted
                  playsInline
                />
              ) : (
                <img
                  src={activePortraitSrc}
                  alt={hero.title}
                  className="rvh-sheet-hero-img"
                />
              )}
            </button>
            {portraitCount > 1 && (
              <>
                <button
                  type="button"
                  className="rvh-sheet-hero-nav rvh-sheet-hero-nav--prev rvh-sheet-hero-nav--sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActivePortraitIndex(
                      (safePortraitIdx - 1 + portraitCount) % portraitCount
                    );
                  }}
                  aria-label="Previous portrait"
                >
                  <IconChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  className="rvh-sheet-hero-nav rvh-sheet-hero-nav--next rvh-sheet-hero-nav--sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActivePortraitIndex(
                      (safePortraitIdx + 1) % portraitCount
                    );
                  }}
                  aria-label="Next portrait"
                >
                  <IconChevronRight size={13} />
                </button>
              </>
            )}
          </div>

          <div className="rvh-sheet-hero-compact-info">
            {hero.campaignTitle && (
              <span className="rvh-sheet-hero-compact-campaign">
                {hero.campaignTitle}
              </span>
            )}
            <h1 className="rvh-sheet-hero-compact-title">{hero.title}</h1>
            {hero.subtitle && (
              <div className="rvh-sheet-hero-compact-subtitle">
                {hero.subtitle}
              </div>
            )}
            {portraitCount > 1 && (
              <div className="rvh-sheet-hero-compact-dots" aria-hidden="true">
                {hero.images.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={
                      idx === safePortraitIdx
                        ? "rvh-sheet-hero-dot rvh-sheet-hero-dot--active"
                        : "rvh-sheet-hero-dot"
                    }
                    onClick={() => setActivePortraitIndex(idx)}
                  />
                ))}
              </div>
            )}
          </div>

          {hero.onToggleStyle && (
            <button
              type="button"
              className="rvh-sheet-hero-style-btn rvh-sheet-hero-style-btn--compact"
              onClick={hero.onToggleStyle}
              title={hero.toggleStyleLabel}
              aria-label={hero.toggleStyleLabel}
            >
              <IconImage size={13} />
            </button>
          )}
        </section>
      )}

      {hasHeroBanner && hero && activePortraitSrc && hero.style === "banner" && (
        /* Option 1: Cinematic Full-Width Portrait Banner */
        <section className="rvh-sheet-hero-banner">
          <button
            type="button"
            className="rvh-sheet-hero-image-btn"
            onClick={() => hero.onOpenLightbox?.(safePortraitIdx)}
            aria-label={hero.title}
          >
            {isVideoMediaUrl(activePortraitSrc) ? (
              <video
                key={activePortraitSrc}
                src={activePortraitSrc}
                className="rvh-sheet-hero-img rvh-sheet-hero-video"
                preload="auto"
                autoPlay
                loop
                muted
                playsInline
              />
            ) : (
              <img
                src={activePortraitSrc}
                alt={hero.title}
                className="rvh-sheet-hero-img"
              />
            )}
            <div className="rvh-sheet-hero-scrim" />
            <div className="rvh-sheet-hero-overlay">
              {hero.campaignTitle && (
                <span className="rvh-sheet-hero-campaign">
                  {hero.campaignTitle}
                </span>
              )}
              <h1 className="rvh-sheet-hero-title">{hero.title}</h1>
              {hero.subtitle && (
                <div className="rvh-sheet-hero-subtitle">{hero.subtitle}</div>
              )}
            </div>
          </button>

          {hero.onToggleStyle && (
            <button
              type="button"
              className="rvh-sheet-hero-style-btn rvh-sheet-hero-style-btn--banner"
              onClick={(e) => {
                e.stopPropagation();
                hero.onToggleStyle?.();
              }}
              title={hero.toggleStyleLabel}
              aria-label={hero.toggleStyleLabel}
            >
              <IconCards size={13} />
            </button>
          )}

          {portraitCount > 1 && (
            <>
              <button
                type="button"
                className="rvh-sheet-hero-nav rvh-sheet-hero-nav--prev"
                onClick={(e) => {
                  e.stopPropagation();
                  setActivePortraitIndex(
                    (safePortraitIdx - 1 + portraitCount) % portraitCount
                  );
                }}
                aria-label="Previous portrait"
              >
                <IconChevronLeft size={15} />
              </button>
              <button
                type="button"
                className="rvh-sheet-hero-nav rvh-sheet-hero-nav--next"
                onClick={(e) => {
                  e.stopPropagation();
                  setActivePortraitIndex((safePortraitIdx + 1) % portraitCount);
                }}
                aria-label="Next portrait"
              >
                <IconChevronRight size={15} />
              </button>
              <div className="rvh-sheet-hero-dots" aria-hidden="true">
                {hero.images.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={
                      idx === safePortraitIdx
                        ? "rvh-sheet-hero-dot rvh-sheet-hero-dot--active"
                        : "rvh-sheet-hero-dot"
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      setActivePortraitIndex(idx);
                    }}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      )}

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
        className={
          hasHeroBanner
            ? "rvh-ttrpg-sheet-host rvh-ttrpg-sheet-host--has-hero markdown-rendered"
            : "rvh-ttrpg-sheet-host markdown-rendered"
        }
      />
    </div>
  );
};
