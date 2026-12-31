import React, { useEffect, useRef, useState } from "react";
import {
  Component,
  MarkdownRenderer,
  type App,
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
  stateSyncNonce?: number;
  onTtrpgInteraction?: () => void;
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
  stateSyncNonce = 0,
  onTtrpgInteraction,
  loadingLabel,
  errorLabel,
  pluginMissingBanner,
  openNoteLabel,
  onOpenSheetNote,
}) => {
  const slot0Ref = useRef<HTMLDivElement | null>(null);
  const slot1Ref = useRef<HTMLDivElement | null>(null);
  const activeSlotRef = useRef<0 | 1>(0);
  const activeChildRef = useRef<Component | null>(null);
  const mountedPathRef = useRef<string | null>(null);
  const lastRawRef = useRef<string | null>(null);
  const lastRefreshNonceRef = useRef<number>(refreshNonce);
  const lastStateSyncNonceRef = useRef<number>(stateSyncNonce);
  const renderSeqRef = useRef<number>(0);
  const interactionTimerRef = useRef<number | null>(null);
  const onTtrpgInteractionRef = useRef(onTtrpgInteraction);
  onTtrpgInteractionRef.current = onTtrpgInteraction;

  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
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

  // Live reload when the underlying sheet Markdown note metadata/content changes.
  // Subscribing only to `metadataCache.changed` guarantees frontmatter values
  // (e.g. {{ frontmatter.ouro }}) are already fresh and avoids double-reloading
  // after `vault.modify`.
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

    const metaRef = app.metadataCache.on("changed", (file: TFile) => {
      if (file.path === sheetPath) {
        scheduleReload();
      }
    });

    return () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      app.metadataCache.offref(metaRef);
    };
  }, [app, sheetPath]);

  // Clean up any active MarkdownRenderer child strictly on full unmount
  useEffect(() => {
    return () => {
      renderSeqRef.current += 1;
      if (interactionTimerRef.current !== null) {
        window.clearTimeout(interactionTimerRef.current);
        interactionTimerRef.current = null;
      }
      activeChildRef.current?.unload();
      activeChildRef.current = null;
      slot0Ref.current?.replaceChildren();
      slot1Ref.current?.replaceChildren();
    };
  }, []);

  // Double-buffered seamless rendering: on live refreshes of the same sheetPath,
  // renders into the hidden sibling buffer and swaps atomically after paint so
  // the sheet NEVER flashes blank or jumps scroll.
  useEffect(() => {
    const slot0 = slot0Ref.current;
    const slot1 = slot1Ref.current;
    if (!slot0 || !slot1) return;

    const seq = ++renderSeqRef.current;
    const isPathSwitch = mountedPathRef.current !== sheetPath;
    const isManualRefresh = lastRefreshNonceRef.current !== refreshNonce;
    const isStateSync = lastStateSyncNonceRef.current !== stateSyncNonce;

    if (isPathSwitch) {
      activeChildRef.current?.unload();
      activeChildRef.current = null;
      slot0.replaceChildren();
      slot1.replaceChildren();
      slot0.classList.remove("rvh-ttrpg-sheet-host--staging");
      slot1.classList.add("rvh-ttrpg-sheet-host--staging");
      activeSlotRef.current = 0;
      setActiveSlot(0);
      mountedPathRef.current = sheetPath;
      lastRawRef.current = null;
      setMounting(true);
    }

    setRenderError(null);

    const nextChild = new Component();
    nextChild.load();
    let committed = false;

    const mountSheet = async (): Promise<void> => {
      try {
        const abstract = app.vault.getAbstractFileByPath(sheetPath);
        if (!abstract || !("extension" in abstract)) {
          throw new Error(sheetPath);
        }
        const raw = await app.vault.cachedRead(abstract as TFile);
        if (seq !== renderSeqRef.current) return;

        // Skip redundant re-render if raw content is unchanged and neither manual refresh nor state sync
        if (
          !isPathSwitch &&
          !isManualRefresh &&
          !isStateSync &&
          lastRawRef.current === raw
        ) {
          nextChild.unload();
          return;
        }

        const body = stripFrontmatter(raw).trim();
        const prevSlot = activeSlotRef.current;
        const targetSlot: 0 | 1 = isPathSwitch ? 0 : prevSlot === 0 ? 1 : 0;
        const targetEl = targetSlot === 0 ? slot0 : slot1;
        const prevEl = targetSlot === 0 ? slot1 : slot0;

        targetEl.replaceChildren();
        await MarkdownRenderer.render(app, body, targetEl, sheetPath, nextChild);
        if (seq !== renderSeqRef.current) return;

        // Wait briefly so TTRPG UI Toolkit async widgets (`kv.get()` + Vue mount) finish
        // inside the staging slot; bounded by setTimeout so background tabs never stall on rAF.
        await new Promise<void>((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          const fallback = window.setTimeout(done, 75);
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              window.setTimeout(() => {
                window.clearTimeout(fallback);
                done();
              }, 24);
            });
          });
        });
        if (seq !== renderSeqRef.current) return;

        // Atomic swap: reveal the fully rendered buffer before retiring the old one
        const oldChild = activeChildRef.current;
        targetEl.classList.remove("rvh-ttrpg-sheet-host--staging");
        if (targetEl !== prevEl) {
          prevEl.classList.add("rvh-ttrpg-sheet-host--staging");
        }
        activeSlotRef.current = targetSlot;
        setActiveSlot(targetSlot);
        activeChildRef.current = nextChild;
        lastRawRef.current = raw;
        lastRefreshNonceRef.current = refreshNonce;
        lastStateSyncNonceRef.current = stateSyncNonce;
        committed = true;

        oldChild?.unload();
        if (targetEl !== prevEl) {
          prevEl.replaceChildren();
        }
        setMounting(false);
      } catch (err) {
        if (seq === renderSeqRef.current) {
          setMounting(false);
          setRenderError(err instanceof Error ? err.message : errorLabel);
        }
      } finally {
        if (!committed) {
          nextChild.unload();
        }
      }
    };

    void mountSheet();

    return () => {
      // Only cancel an in-flight render; keep the currently visible buffer alive!
      if (!committed) {
        renderSeqRef.current += 1;
        nextChild.unload();
      }
    };
  }, [app, sheetPath, refreshNonce, stateSyncNonce, fileRevision, errorLabel]);

  const scheduleInteractionNotify = (): void => {
    if (!onTtrpgInteractionRef.current) return;
    if (interactionTimerRef.current !== null) {
      window.clearTimeout(interactionTimerRef.current);
    }
    interactionTimerRef.current = window.setTimeout(() => {
      interactionTimerRef.current = null;
      onTtrpgInteractionRef.current?.();
    }, 95);
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (
      target.closest(
        'button, [role="button"], [role="checkbox"], input[type="checkbox"]'
      )
    ) {
      scheduleInteractionNotify();
    }
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (target.closest("button, input")) {
      scheduleInteractionNotify();
    }
  };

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
        className="rvh-ttrpg-sheet-stage"
        onClickCapture={handleStageClick}
        onKeyDownCapture={handleStageKeyDown}
      >
        <div
          ref={slot0Ref}
          className={[
            "rvh-ttrpg-sheet-host",
            hasHeroBanner ? "rvh-ttrpg-sheet-host--has-hero" : "",
            activeSlot !== 0 ? "rvh-ttrpg-sheet-host--staging" : "",
            "markdown-rendered",
          ]
            .filter(Boolean)
            .join(" ")}
        />
        <div
          ref={slot1Ref}
          className={[
            "rvh-ttrpg-sheet-host",
            hasHeroBanner ? "rvh-ttrpg-sheet-host--has-hero" : "",
            activeSlot !== 1 ? "rvh-ttrpg-sheet-host--staging" : "",
            "markdown-rendered",
          ]
            .filter(Boolean)
            .join(" ")}
        />
      </div>
    </div>
  );
};
