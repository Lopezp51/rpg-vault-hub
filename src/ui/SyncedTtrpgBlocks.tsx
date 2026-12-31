import React, { useEffect, useRef, useState } from "react";
import { Component, MarkdownRenderer, type App } from "obsidian";

export interface SyncedTtrpgBlocksProps {
  app: App;
  sheetPath: string;
  markdown: string;
  syncNonce: number;
  onLocalInteraction?: () => void;
  className?: string;
}

/**
 * Renders a focused subset of `ttrpg-ui-toolkit` code blocks (e.g. Health/Rests,
 * Spell Slots, or Ability Charges) bound to `sheetPath` so it shares the exact
 * live KV cache and event bus with the full Character Sheet.
 *
 * Uses double-buffered swapping so cross-view live updates never flash or jump scroll.
 */
export const SyncedTtrpgBlocks: React.FC<SyncedTtrpgBlocksProps> = ({
  app,
  sheetPath,
  markdown,
  syncNonce,
  onLocalInteraction,
  className,
}) => {
  const slot0Ref = useRef<HTMLDivElement | null>(null);
  const slot1Ref = useRef<HTMLDivElement | null>(null);
  const activeSlotRef = useRef<0 | 1>(0);
  const activeChildRef = useRef<Component | null>(null);
  const mountedKeyRef = useRef<string | null>(null);
  const lastSyncNonceRef = useRef<number>(syncNonce);
  const renderSeqRef = useRef<number>(0);
  const interactionTimerRef = useRef<number | null>(null);
  const onLocalInteractionRef = useRef(onLocalInteraction);
  onLocalInteractionRef.current = onLocalInteraction;

  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);

  // Cleanup strictly on unmount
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

  useEffect(() => {
    const slot0 = slot0Ref.current;
    const slot1 = slot1Ref.current;
    if (!slot0 || !slot1) return;

    const trimmed = markdown.trim();
    const renderKey = `${sheetPath}\n::\n${trimmed}`;
    const isInitialOrPathChange = mountedKeyRef.current !== renderKey;
    const isSyncRefresh = lastSyncNonceRef.current !== syncNonce;

    if (!trimmed) {
      renderSeqRef.current += 1;
      activeChildRef.current?.unload();
      activeChildRef.current = null;
      slot0.replaceChildren();
      slot1.replaceChildren();
      mountedKeyRef.current = null;
      return;
    }

    if (!isInitialOrPathChange && !isSyncRefresh) {
      return;
    }

    const seq = ++renderSeqRef.current;
    const isFirstMount = mountedKeyRef.current === null;

    if (isFirstMount) {
      slot0.classList.remove("rvh-ttrpg-sheet-host--staging");
      slot1.classList.add("rvh-ttrpg-sheet-host--staging");
      activeSlotRef.current = 0;
      setActiveSlot(0);
    }

    const nextChild = new Component();
    nextChild.load();
    let committed = false;

    const mountBlocks = async (): Promise<void> => {
      try {
        const prevSlot = activeSlotRef.current;
        const targetSlot: 0 | 1 = isFirstMount ? 0 : prevSlot === 0 ? 1 : 0;
        const targetEl = targetSlot === 0 ? slot0 : slot1;
        const prevEl = targetSlot === 0 ? slot1 : slot0;

        targetEl.replaceChildren();
        await MarkdownRenderer.render(app, trimmed, targetEl, sheetPath, nextChild);
        if (seq !== renderSeqRef.current) return;

        // Wait briefly for TTRPG UI Toolkit async `kv.get()` + Vue mount; bounded
        // by setTimeout so hidden/background tabs never stall on requestAnimationFrame.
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

        const oldChild = activeChildRef.current;
        targetEl.classList.remove("rvh-ttrpg-sheet-host--staging");
        if (targetEl !== prevEl) {
          prevEl.classList.add("rvh-ttrpg-sheet-host--staging");
        }
        activeSlotRef.current = targetSlot;
        setActiveSlot(targetSlot);
        activeChildRef.current = nextChild;
        mountedKeyRef.current = renderKey;
        lastSyncNonceRef.current = syncNonce;
        committed = true;

        oldChild?.unload();
        if (targetEl !== prevEl) {
          prevEl.replaceChildren();
        }
      } catch {
        // Ignore transient unmount/render errors
      } finally {
        if (!committed) {
          nextChild.unload();
        }
      }
    };

    void mountBlocks();

    return () => {
      if (!committed) {
        renderSeqRef.current += 1;
        nextChild.unload();
      }
    };
  }, [app, sheetPath, markdown, syncNonce]);

  const scheduleInteractionNotify = (): void => {
    if (!onLocalInteractionRef.current) return;
    if (interactionTimerRef.current !== null) {
      window.clearTimeout(interactionTimerRef.current);
    }
    interactionTimerRef.current = window.setTimeout(() => {
      interactionTimerRef.current = null;
      onLocalInteractionRef.current?.();
    }, 95);
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>): void => {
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (target.closest("button, input")) {
      scheduleInteractionNotify();
    }
  };

  const hostBase = [
    "rvh-ttrpg-sheet-host",
    "rvh-ttrpg-sheet-host--quick",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className="rvh-ttrpg-sheet-stage rvh-ttrpg-quick-stage"
      onClickCapture={handleClick}
      onKeyDownCapture={handleKeyDown}
    >
      <div
        ref={slot0Ref}
        className={[
          hostBase,
          activeSlot !== 0 ? "rvh-ttrpg-sheet-host--staging" : "",
          "markdown-rendered",
        ]
          .filter(Boolean)
          .join(" ")}
      />
      <div
        ref={slot1Ref}
        className={[
          hostBase,
          activeSlot !== 1 ? "rvh-ttrpg-sheet-host--staging" : "",
          "markdown-rendered",
        ]
          .filter(Boolean)
          .join(" ")}
      />
    </div>
  );
};
