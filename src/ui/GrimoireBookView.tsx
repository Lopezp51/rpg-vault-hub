import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TFile } from "obsidian";
import { collectUniqueBacklinkConnections } from "../data/backlinks";
import { rgbToHex } from "../data/colorExtract";
import { formatDisplayDate } from "../i18n/index";
import {
  buildCharacterChronicleBook,
  buildCharacterGrimoireBook,
  buildGrimoireBook,
  buildGrimoireSpreads,
  resolveAnchoredSpreadIndex,
  resolveCampaignGrimoireConfig,
  resolveCharacterChronicleGrimoireConfig,
  resolveCharacterGrimoireConfig,
  type GrimoirePage,
  type GrimoireSectionId,
  type GrimoireSpread,
  type GrimoireSpreadsResult,
  type GrimoireTabDescriptor,
} from "../data/grimoire";
import {
  normalizeEntityName,
  slugify,
  stripYamlFrontmatter,
} from "../data/schema";
import {
  parseSessionLayers,
  type SessionBriefMode,
} from "../data/sessionLayers";
import type {
  CampaignRecord,
  GrimoireBookMode,
  GrimoireConfig,
  PcRecord,
  SessionLayerMode,
} from "../data/types";
import { updateEntityFrontmatter } from "../services/frontmatterWriter";
import { BookCoverCustomizer } from "./BookCoverCustomizer";
import { GrimoireCoverArt, GrimoireEmblemIcon } from "./GrimoireCoverArt";
import { useHub } from "./HubContext";
import {
  IconBackpack,
  IconBookClosed,
  IconBookOpen,
  IconChevronLeft,
  IconChevronRight,
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconFeather,
  IconImage,
  IconLayers,
  IconLayoutColumns,
  IconLock,
  IconMapPin,
  IconPalette,
  IconPin,
  IconPipette,
  IconShield,
  IconUnlock,
  NpcStatusIcon,
} from "./icons";
import { Lightbox } from "./Lightbox";
import { MarkdownBody } from "./MarkdownBody";

export interface GrimoireBookViewProps {
  mode: GrimoireBookMode;
  campaign?: CampaignRecord;
  character?: PcRecord;
  gmViewEnabled: boolean;
  routePageAnchor?: string;
  routeSessionPath?: string;
  routeSyncNonce?: number;
  isPinnedDefault?: boolean;
  onTogglePinDefault?: () => void;
  onBackToShelf: () => void;
  onAnchorChange?: (pageAnchor: string, sessionPath?: string) => void;
  onOpenInChronicle?: (sessionPath: string) => void;
  onOpenEntityInNotebook?: (targetName: string) => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface FlipTransitionState {
  direction: "next" | "prev";
  nonce: number;
  fromSpread: GrimoireSpread;
  toSpread: GrimoireSpread;
  settling: boolean;
}

const FLIP_TURN_DURATION_MS = 580;
const FLIP_SETTLE_DURATION_MS = 45;
const COVER_OPEN_DURATION_MS = 1050;
const COVER_CLOSE_DURATION_MS = 840;

export const GrimoireBookView: React.FC<GrimoireBookViewProps> = ({
  mode,
  campaign,
  character,
  gmViewEnabled,
  routePageAnchor,
  routeSessionPath,
  routeSyncNonce = 0,
  isPinnedDefault = false,
  onTogglePinDefault,
  onBackToShelf,
  onAnchorChange,
  onOpenInChronicle,
  onOpenEntityInNotebook,
}) => {
  const { app, plugin, index, settings, lang, t, openNote, updateSettings, resolveImageSrc } =
    useHub();

  const isCharacterBook = Boolean(character);
  const isChronicle = mode === "chronicle";
  const isCharacterChronicle = isChronicle && isCharacterBook;
  const ownerKind: "character" | "campaign" = isCharacterBook
    ? "character"
    : "campaign";
  const ownerPath = character ? character.path : campaign?.path ?? "";
  const ownerTitle = character ? character.title : campaign?.title ?? "";
  const ownerSlug = character
    ? isCharacterChronicle
      ? `${slugify(character.title)}-livro`
      : slugify(character.title)
    : campaign?.slug ?? "grimoire";
  const ownerKey = character
    ? `pc:${character.path}`
    : `camp:${campaign?.slug ?? ""}`;
  const fontScale = settings.grimoireFontScale ?? 1;

  const resolveCurrentConfig = useCallback((): GrimoireConfig => {
    if (character) {
      return isChronicle
        ? resolveCharacterChronicleGrimoireConfig(character)
        : resolveCharacterGrimoireConfig(character);
    }
    if (campaign) return resolveCampaignGrimoireConfig(campaign);
    return resolveCampaignGrimoireConfig({ slug: "grimoire", role: "player" });
  }, [character, campaign, isChronicle]);

  // All hooks MUST be called unconditionally before any return
  const [localConfig, setLocalConfig] = useState<GrimoireConfig>(() =>
    resolveCurrentConfig()
  );
  const [satelliteBodies, setSatelliteBodies] = useState<
    Record<string, string>
  >({});
  const [chapterBodies, setChapterBodies] = useState<Record<string, string>>(
    {}
  );
  const [customizerOpen, setCustomizerOpen] = useState(
    () => routePageAnchor === "grimoire:customizer"
  );
  const [draftConfig, setDraftConfig] = useState<GrimoireConfig | null>(null);
  const [studioPreviewMode, setStudioPreviewMode] = useState<"closed" | "open">(
    "closed"
  );
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [loupeState, setLoupeState] = useState<{
    x: number;
    y: number;
    hex: string;
  } | null>(null);
  const eyedropperCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savedJustNow, setSavedJustNow] = useState(false);
  const [briefMode, setBriefMode] = useState<SessionBriefMode>("brief");
  const [spreadIndex, setSpreadIndex] = useState<number>(() =>
    routePageAnchor === "grimoire:customizer" ||
    routePageAnchor === "grimoire:cover"
      ? 0
      : 1
  );
  const [flipState, setFlipState] = useState<FlipTransitionState | null>(null);
  const [coverPhase, setCoverPhase] = useState<"idle" | "opening" | "closing">(
    () =>
      !routePageAnchor && !routeSessionPath && !prefersReducedMotion()
        ? "opening"
        : "idle"
  );
  const [autoSinglePage, setAutoSinglePage] = useState<boolean>(() =>
    typeof document !== "undefined"
      ? document.body.classList.contains("is-mobile")
      : false
  );
  const [manualSinglePage, setManualSinglePage] = useState<boolean | null>(
    null
  );
  const [revealedSpoilers, setRevealedSpoilers] = useState<
    Record<string, boolean>
  >({});
  const [revealedGmBlocks, setRevealedGmBlocks] = useState<
    Record<string, boolean>
  >({});
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);
  const flipTimerRef = useRef<number | null>(null);
  const flipSettleTimerRef = useRef<number | null>(null);
  const coverTimerRef = useRef<number | null>(null);
  const activePageIdRef = useRef<string>("grimoire:cover");
  const returnSpreadRef = useRef<number>(1);
  const prevSpreadDataRef = useRef<GrimoireSpreadsResult | null>(null);
  const lastSyncKeyRef = useRef<string>("");
  const prevOwnerResetKeyRef = useRef<string>(`${ownerKey}|${mode}`);

  const singlePageMode = autoSinglePage || manualSinglePage === true;

  const cancelFlipAnimation = useCallback(() => {
    if (flipTimerRef.current !== null) {
      window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = null;
    }
    if (flipSettleTimerRef.current !== null) {
      window.clearTimeout(flipSettleTimerRef.current);
      flipSettleTimerRef.current = null;
    }
    setFlipState(null);
  }, []);

  const cancelCoverAnimation = useCallback(() => {
    if (coverTimerRef.current !== null) {
      window.clearTimeout(coverTimerRef.current);
      coverTimerRef.current = null;
    }
    setCoverPhase("idle");
  }, []);

  // Reset book-scoped defaults ONLY when switching to a different campaign/character/mode
  // (never on initial mount, so coverPhase="opening" paints on Frame 0 with ZERO white flash!)
  useEffect(() => {
    const nextResetKey = `${ownerKey}|${mode}`;
    if (prevOwnerResetKeyRef.current === nextResetKey) return;
    prevOwnerResetKeyRef.current = nextResetKey;

    cancelCoverAnimation();
    cancelFlipAnimation();
    setLocalConfig(resolveCurrentConfig());
    setDraftConfig(null);
    setEyedropperActive(false);
    setLoupeState(null);
    setCustomizerOpen(routePageAnchor === "grimoire:customizer");
    setRevealedSpoilers({});
    setRevealedGmBlocks({});
    returnSpreadRef.current = 1;
    lastSyncKeyRef.current = "";
  }, [ownerKey, mode, cancelCoverAnimation, cancelFlipAnimation]);

  useEffect(() => {
    setLocalConfig(resolveCurrentConfig());
  }, [resolveCurrentConfig]);

  // Load character satellite note contents asynchronously when viewing a Character Journal
  useEffect(() => {
    if (!character || isChronicle || character.satelliteNotes.length === 0) {
      setSatelliteBodies({});
      return;
    }
    let cancelled = false;
    const loadSatellites = async (): Promise<void> => {
      const bodies: Record<string, string> = {};
      for (const sat of character.satelliteNotes) {
        if (sat.kind === "excalidraw") continue;
        const abstract = app.vault.getAbstractFileByPath(sat.path);
        if (abstract && "extension" in abstract) {
          try {
            const raw = await app.vault.cachedRead(abstract as TFile);
            bodies[sat.path] = stripYamlFrontmatter(raw);
          } catch {
            // Skip unreadable satellite note
          }
        }
      }
      if (!cancelled) {
        setSatelliteBodies(bodies);
      }
    };
    void loadSatellites();
    return () => {
      cancelled = true;
    };
  }, [app, character, isChronicle]);

  // Load character solo literary chapter contents asynchronously when viewing a Character Chronicle Book
  useEffect(() => {
    if (
      !character ||
      !isChronicle ||
      !character.bookChapters ||
      character.bookChapters.length === 0
    ) {
      setChapterBodies({});
      return;
    }
    let cancelled = false;
    const loadChapters = async (): Promise<void> => {
      const bodies: Record<string, string> = {};
      for (const ch of character.bookChapters) {
        const abstract = app.vault.getAbstractFileByPath(ch.path);
        if (abstract && "extension" in abstract) {
          try {
            const raw = await app.vault.cachedRead(abstract as TFile);
            bodies[ch.path] = stripYamlFrontmatter(raw);
          } catch {
            // Skip unreadable chapter note
          }
        }
      }
      if (!cancelled) {
        setChapterBodies(bodies);
      }
    };
    void loadChapters();
    return () => {
      cancelled = true;
    };
  }, [app, character, isChronicle]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
      if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
      if (flipSettleTimerRef.current !== null) window.clearTimeout(flipSettleTimerRef.current);
      if (coverTimerRef.current !== null) window.clearTimeout(coverTimerRef.current);
    };
  }, []);

  // Responsive single-page detection (< 860px or Obsidian mobile emulation)
  useEffect(() => {
    const checkMode = (width: number): void => {
      const isMobileBody = document.body.classList.contains("is-mobile");
      if (isMobileBody) {
        setAutoSinglePage(true);
        return;
      }
      if (width > 0) {
        setAutoSinglePage(width < 860);
      }
    };

    const measure = (): void => {
      const node = rootRef.current;
      if (!node) return;
      const rectWidth = Math.round(node.getBoundingClientRect().width);
      checkMode(rectWidth || node.clientWidth);
    };

    measure();

    const el = rootRef.current;
    const resizeObs =
      typeof ResizeObserver !== "undefined" && el
        ? new ResizeObserver((entries) => {
            const w = Math.round(
              entries[0]?.contentRect.width ??
                rootRef.current?.getBoundingClientRect().width ??
                0
            );
            checkMode(w);
          })
        : null;
    if (resizeObs && el) {
      resizeObs.observe(el);
    }

    const bodyObs = new MutationObserver(() => {
      measure();
    });
    bodyObs.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const onWindowResize = (): void => measure();
    window.addEventListener("resize", onWindowResize);
    const workspaceResizeRef = app.workspace.on("resize", measure);

    return () => {
      resizeObs?.disconnect();
      bodyObs.disconnect();
      window.removeEventListener("resize", onWindowResize);
      app.workspace.offref(workspaceResizeRef);
    };
  }, [app]);

  const campaignEntities = useMemo(() => {
    const targetSlug = campaign?.slug ?? character?.campaignSlug ?? "";
    const targetTitle = campaign?.title ?? character?.campaign ?? "";
    if (!targetSlug) {
      return {
        sessions: [],
        npcs: [],
        locations: [],
        lore: [],
        items: [],
        pcs: [],
        monsters: [],
      };
    }
    return {
      sessions: index.sessions.filter((s) => s.campaignSlug === targetSlug),
      npcs: index.npcs.filter((n) => n.campaignSlug === targetSlug),
      locations: index.locations.filter((l) => l.campaignSlug === targetSlug),
      lore: index.lore.filter((l) => l.campaignSlug === targetSlug),
      items: index.items.filter((i) => i.campaignSlug === targetSlug),
      pcs: index.pcs.filter((p) => p.campaignSlug === targetSlug),
      monsters: index.monsters.filter(
        (m) =>
          m.campaignSlug === targetSlug ||
          (targetTitle &&
            m.campaigns.some(
              (c) => normalizeEntityName(c) === normalizeEntityName(targetTitle)
            ))
      ),
    };
  }, [index, campaign?.slug, campaign?.title, character?.campaignSlug, character?.campaign]);

  const effectiveCampaign = useMemo<CampaignRecord | undefined>(
    () => (campaign ? { ...campaign, grimoire: localConfig } : undefined),
    [campaign, localConfig]
  );

  const effectiveCharacter = useMemo<PcRecord | undefined>(
    () =>
      character
        ? isChronicle
          ? { ...character, chronicleGrimoire: localConfig }
          : { ...character, grimoire: localConfig }
        : undefined,
    [character, isChronicle, localConfig]
  );

  const bookLayerMode: SessionLayerMode =
    briefMode === "summary"
      ? "summary"
      : briefMode === "notes"
      ? "notes"
      : "all";

  const book = useMemo(() => {
    const baseChars = isChronicle
      ? singlePageMode
        ? 1280
        : 1920
      : singlePageMode
      ? 1200
      : 1820;
    const scaledMaxChars = Math.max(
      760,
      Math.round(baseChars / Math.pow(fontScale, 1.15))
    );
    if (effectiveCharacter && isChronicle) {
      return buildCharacterChronicleBook(effectiveCharacter, {
        campaign: effectiveCampaign,
        campaignSessions: campaignEntities.sessions,
        chapterBodies,
        gmViewEnabled,
        maxCharsPerPage: scaledMaxChars,
      });
    }
    if (effectiveCharacter) {
      return buildCharacterGrimoireBook(effectiveCharacter, {
        campaign: effectiveCampaign,
        campaignSessions: campaignEntities.sessions,
        satelliteBodies,
        gmViewEnabled,
        maxCharsPerPage: scaledMaxChars,
      });
    }
    if (effectiveCampaign) {
      return buildGrimoireBook(effectiveCampaign, campaignEntities, {
        mode,
        gmViewEnabled,
        layerMode: bookLayerMode,
        maxCharsPerPage: scaledMaxChars,
        includeVeiledGmOnly: effectiveCampaign.role === "gm",
      });
    }
    // Defensive fallback (should not occur when caller provides campaign or character)
    return buildGrimoireBook(
      {
        id: "",
        path: "",
        fileName: "",
        folder: "",
        type: "campaign",
        title: ownerTitle,
        campaign: ownerTitle,
        campaignSlug: ownerSlug,
        slug: ownerSlug,
        system: "RPG",
        role: "player",
        status: "active",
        setting: "",
        folderPath: "",
        gallery: [],
        gmOnly: false,
        tags: [],
        mtime: 0,
        bodyExcerpt: "",
        rawBody: "",
        wikilinks: [],
        extraFrontmatterKeys: [],
        grimoire: localConfig,
      },
      campaignEntities,
      { mode, gmViewEnabled, maxCharsPerPage: scaledMaxChars }
    );
  }, [
    effectiveCharacter,
    effectiveCampaign,
    campaignEntities,
    satelliteBodies,
    chapterBodies,
    mode,
    gmViewEnabled,
    bookLayerMode,
    isChronicle,
    singlePageMode,
    fontScale,
    ownerTitle,
    ownerSlug,
    localConfig,
  ]);

  const spreadData = useMemo(
    () => buildGrimoireSpreads(book.pages, singlePageMode),
    [book.pages, singlePageMode]
  );

  const totalSpreads = spreadData.spreads.length;

  // Apply external route anchor / session jump (or 1-click direct cover-open from Shelf!)
  useEffect(() => {
    const syncKey = `${mode}|${ownerKey}|${routeSyncNonce}|${routePageAnchor ?? ""}|${routeSessionPath ?? ""}`;
    if (lastSyncKeyRef.current === syncKey) return;
    lastSyncKeyRef.current = syncKey;

    if (routePageAnchor === "grimoire:customizer") {
      cancelCoverAnimation();
      cancelFlipAnimation();
      activePageIdRef.current = "grimoire:cover";
      setSpreadIndex(0);
      setCustomizerOpen(true);
      return;
    }

    let desiredPageId: string | undefined;
    if (routePageAnchor) {
      if (routePageAnchor === "grimoire:cover") {
        desiredPageId = "grimoire:cover";
      } else if (spreadData.pageIdToSpreadIndex[routePageAnchor] !== undefined) {
        desiredPageId = routePageAnchor;
      } else if (routePageAnchor.startsWith("entity-name:")) {
        const normName = normalizeEntityName(
          routePageAnchor.slice("entity-name:".length)
        );
        desiredPageId = book.entityNameToPageId[normName];
      } else {
        desiredPageId = routePageAnchor;
      }
    }

    if (!desiredPageId && routeSessionPath) {
      desiredPageId = book.entityPathToPageId[routeSessionPath];
    }

    if (desiredPageId) {
      const targetIdx = resolveAnchoredSpreadIndex(
        desiredPageId,
        spreadData,
        0
      );
      setCustomizerOpen(false);
      if (
        desiredPageId === activePageIdRef.current &&
        targetIdx === spreadIndex
      ) {
        return;
      }
      cancelCoverAnimation();
      cancelFlipAnimation();
      activePageIdRef.current = desiredPageId;
      setSpreadIndex(targetIdx);
      return;
    }

    // 1-Click Direct Open from Shelf -> open immediately to TOC (spread 1) with 3D cover-swing!
    const openIdx = totalSpreads > 1 ? 1 : 0;
    const openSpread = spreadData.spreads[openIdx];
    const openAnchor =
      openSpread?.left?.id ?? openSpread?.right?.id ?? "grimoire:cover";
    cancelFlipAnimation();
    if (coverTimerRef.current !== null) {
      window.clearTimeout(coverTimerRef.current);
      coverTimerRef.current = null;
    }
    setCustomizerOpen(false);
    activePageIdRef.current = openAnchor;
    setSpreadIndex(openIdx);
    if (openIdx > 0 && !prefersReducedMotion()) {
      setCoverPhase("opening");
      coverTimerRef.current = window.setTimeout(() => {
        coverTimerRef.current = null;
        setCoverPhase("idle");
      }, COVER_OPEN_DURATION_MS);
    } else {
      setCoverPhase("idle");
    }
  }, [
    mode,
    ownerKey,
    routePageAnchor,
    routeSessionPath,
    routeSyncNonce,
    totalSpreads,
    book.entityPathToPageId,
    book.entityNameToPageId,
    spreadData,
    cancelCoverAnimation,
    cancelFlipAnimation,
  ]);

  // Keep current page anchored when spreads rebuild (e.g. Desktop <-> Tablet resize)
  useEffect(() => {
    if (prevSpreadDataRef.current && prevSpreadDataRef.current !== spreadData) {
      prevSpreadDataRef.current = spreadData;
      const anchored = resolveAnchoredSpreadIndex(
        activePageIdRef.current,
        spreadData,
        spreadIndex
      );
      if (anchored !== spreadIndex) {
        setSpreadIndex(anchored);
        return;
      }
    } else {
      prevSpreadDataRef.current = spreadData;
    }

    if (totalSpreads > 0 && spreadIndex >= totalSpreads) {
      setSpreadIndex(totalSpreads - 1);
      return;
    }

    const cur = spreadData.spreads[spreadIndex];
    if (cur) {
      activePageIdRef.current =
        cur.left?.id ?? cur.right?.id ?? "grimoire:cover";
    }
  }, [spreadData, totalSpreads, spreadIndex]);

  const currentSpread: GrimoireSpread | undefined =
    spreadData.spreads[spreadIndex] ?? spreadData.spreads[0];

  // Check if currently visible session in notebook mode supports brief layers (Notes + Summary)
  const activeBriefModes = useMemo<SessionBriefMode[] | null>(() => {
    if (isChronicle) return null;
    const candidate =
      currentSpread?.left?.kind === "session-page"
        ? currentSpread.left.entity
        : currentSpread?.right?.kind === "session-page"
        ? currentSpread.right.entity
        : undefined;
    if (!candidate || candidate.type !== "session") return null;
    const parsed = parseSessionLayers(candidate.rawBody);
    if (!parsed.hasLayers) return null;
    const modes: SessionBriefMode[] = [];
    if (parsed.notes && parsed.summary) modes.push("brief");
    if (parsed.summary) modes.push("summary");
    if (parsed.notes) modes.push("notes");
    return modes.length > 1 ? modes : null;
  }, [isChronicle, currentSpread]);

  const persistGrimoireConfig = useCallback(
    async (next: GrimoireConfig) => {
      setLocalConfig(next);
      if (!ownerPath) return;
      setSavingConfig(true);
      setSavedJustNow(false);
      try {
        await updateEntityFrontmatter(
          app,
          ownerPath,
          isCharacterChronicle
            ? { chronicle_grimoire: next }
            : { grimoire: next }
        );
        setSavedJustNow(true);
        if (savedTimerRef.current !== null) {
          window.clearTimeout(savedTimerRef.current);
        }
        savedTimerRef.current = window.setTimeout(() => {
          setSavedJustNow(false);
        }, 2200);
      } catch (err) {
        console.error("Failed to save grimoire config:", err);
      } finally {
        setSavingConfig(false);
      }
    },
    [app, ownerPath, isCharacterChronicle]
  );

  const commitAnchorToHistory = useCallback(
    (targetIdx: number) => {
      const sp = spreadData.spreads[targetIdx];
      if (!sp) return;
      const anchor = sp.left?.id ?? sp.right?.id ?? "grimoire:cover";
      const entityPath = sp.left?.entityPath ?? sp.right?.entityPath;
      activePageIdRef.current = anchor;
      onAnchorChange?.(anchor, entityPath);
    },
    [spreadData.spreads, onAnchorChange]
  );

  const navigateToSpread = useCallback(
    (targetIdx: number, explicitDir?: "next" | "prev") => {
      const clamped = Math.max(0, Math.min(totalSpreads - 1, targetIdx));
      if (clamped === spreadIndex && coverPhase === "idle") return;

      // Never block rapid clicks: cancel any in-flight cover or flip animation immediately
      if (coverTimerRef.current !== null) {
        window.clearTimeout(coverTimerRef.current);
        coverTimerRef.current = null;
      }
      if (flipTimerRef.current !== null) {
        window.clearTimeout(flipTimerRef.current);
        flipTimerRef.current = null;
      }
      if (flipSettleTimerRef.current !== null) {
        window.clearTimeout(flipSettleTimerRef.current);
        flipSettleTimerRef.current = null;
      }

      const direction = explicitDir ?? (clamped > spreadIndex ? "next" : "prev");
      const reduced = prefersReducedMotion();

      // 1. Opening from closed cover -> physically faithful 3D cover-swing reveal
      if (spreadIndex === 0 && clamped > 0) {
        setCustomizerOpen(false);
        setFlipState(null);
        setSpreadIndex(clamped);
        commitAnchorToHistory(clamped);
        if (!reduced) {
          setCoverPhase("opening");
          coverTimerRef.current = window.setTimeout(() => {
            coverTimerRef.current = null;
            setCoverPhase("idle");
          }, COVER_OPEN_DURATION_MS);
        } else {
          setCoverPhase("idle");
        }
        return;
      }

      // 2. Closing book -> smooth reverse 3D cover-close, then return straight to Shelf!
      if (spreadIndex > 0 && clamped === 0) {
        setFlipState(null);
        if (!reduced) {
          setCoverPhase("closing");
          coverTimerRef.current = window.setTimeout(() => {
            coverTimerRef.current = null;
            setCoverPhase("idle");
            onBackToShelf();
          }, COVER_CLOSE_DURATION_MS);
        } else {
          setCoverPhase("idle");
          onBackToShelf();
        }
        return;
      }

      // 3. Regular open-book double-sided 3D flipbook turn with real page faces
      const fromSpread = spreadData.spreads[spreadIndex];
      const toSpread = spreadData.spreads[clamped];

      setCoverPhase("idle");
      setSpreadIndex(clamped);
      commitAnchorToHistory(clamped);

      if (!reduced && fromSpread && toSpread) {
        const nonce = Date.now();
        setFlipState({
          direction,
          nonce,
          fromSpread,
          toSpread,
          settling: false,
        });
        flipTimerRef.current = window.setTimeout(() => {
          flipTimerRef.current = null;
          setFlipState((prev) =>
            prev && prev.nonce === nonce ? { ...prev, settling: true } : prev
          );
          flipSettleTimerRef.current = window.setTimeout(() => {
            flipSettleTimerRef.current = null;
            setFlipState((prev) =>
              prev && prev.nonce === nonce ? null : prev
            );
          }, FLIP_SETTLE_DURATION_MS);
        }, FLIP_TURN_DURATION_MS);
      } else {
        setFlipState(null);
      }
    },
    [
      spreadIndex,
      totalSpreads,
      coverPhase,
      commitAnchorToHistory,
      spreadData.spreads,
      onBackToShelf,
    ]
  );

  const handlePrevSpread = useCallback(() => {
    if (spreadIndex > 0) {
      navigateToSpread(spreadIndex - 1, "prev");
    }
  }, [spreadIndex, navigateToSpread]);

  const handleNextSpread = useCallback(() => {
    if (spreadIndex < totalSpreads - 1) {
      navigateToSpread(spreadIndex + 1, "next");
    }
  }, [spreadIndex, totalSpreads, navigateToSpread]);

  // Keyboard navigation (bare ArrowLeft / ArrowRight for turning pages — ignoring Alt/Ctrl/Meta combos!)
  useEffect(() => {
    const onKeyDown = (evt: KeyboardEvent): void => {
      if (evt.altKey || evt.ctrlKey || evt.metaKey || evt.shiftKey) return;
      const target = evt.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (lightbox) return;

      if (evt.key === "ArrowRight") {
        evt.preventDefault();
        handleNextSpread();
      } else if (evt.key === "ArrowLeft") {
        evt.preventDefault();
        handlePrevSpread();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleNextSpread, handlePrevSpread, lightbox]);

  const handleJumpToPageId = useCallback(
    (pageId: string): boolean => {
      const idx = spreadData.pageIdToSpreadIndex[pageId];
      if (idx === undefined) return false;
      activePageIdRef.current = pageId;
      navigateToSpread(idx);
      return true;
    },
    [spreadData.pageIdToSpreadIndex, navigateToSpread]
  );

  const handleJumpToTab = useCallback(
    (tab: GrimoireTabDescriptor) => {
      if (tab.section === "cover") {
        navigateToSpread(0, "prev");
        return;
      }
      if (tab.firstPageId && handleJumpToPageId(tab.firstPageId)) {
        return;
      }
      const idx = spreadData.tabSpreadIndex[tab.section];
      if (idx !== undefined) {
        navigateToSpread(idx);
      }
    },
    [spreadData.tabSpreadIndex, navigateToSpread, handleJumpToPageId]
  );

  const handleJumpToEntityByName = useCallback(
    (rawTarget: string): boolean => {
      const clean = rawTarget.split("|")[0].split("#")[0].trim();
      const norm = normalizeEntityName(clean);
      if (!norm) return false;

      if (isChronicle) {
        if (onOpenEntityInNotebook) {
          onOpenEntityInNotebook(clean);
          return true;
        }
        return false;
      }

      const pageId = book.entityNameToPageId[norm];
      if (pageId) {
        return handleJumpToPageId(pageId);
      }
      return false;
    },
    [isChronicle, onOpenEntityInNotebook, book.entityNameToPageId, handleJumpToPageId]
  );

  const handleJumpToEntityByPath = useCallback(
    (entityPath: string): boolean => {
      const pageId = book.entityPathToPageId[entityPath];
      if (pageId) {
        return handleJumpToPageId(pageId);
      }
      return false;
    },
    [book.entityPathToPageId, handleJumpToPageId]
  );

  const activeNotePath = useMemo(() => {
    if (!currentSpread || currentSpread.isCover) return ownerPath;
    return (
      currentSpread.left?.entityPath ??
      currentSpread.right?.entityPath ??
      ownerPath
    );
  }, [currentSpread, ownerPath]);

  const spreadLabel = useMemo(() => {
    if (!currentSpread || currentSpread.isCover) {
      return isChronicle ? t("chronicle.nav.cover") : t("grimoire.nav.cover");
    }
    const left = currentSpread.left;
    const right = currentSpread.right;
    if (left?.kind === "toc" || right?.kind === "toc") {
      if (singlePageMode && left?.kind === "toc" && left.romanNumeral) {
        return `${t("grimoire.nav.toc")} · ${left.romanNumeral}`;
      }
      return t("grimoire.nav.toc");
    }
    const leftNum = left?.pageNumber ?? 0;
    const rightNum = right?.pageNumber ?? 0;
    if (leftNum > 0 && rightNum > 0) {
      return t("grimoire.nav.pageRange", {
        left: leftNum,
        right: rightNum,
        total: book.totalContentPages,
      });
    }
    const num = leftNum || rightNum;
    return num > 0
      ? t("grimoire.nav.pageSingle", {
          page: num,
          total: book.totalContentPages,
        })
      : t("grimoire.nav.toc");
  }, [currentSpread, book.totalContentPages, singlePageMode, isChronicle, t]);

  const activeTabSection: GrimoireSectionId =
    currentSpread?.left?.section ??
    currentSpread?.right?.section ??
    currentSpread?.section ??
    "cover";

  const activeChapterEntityPath =
    currentSpread?.left?.kind === "chronicle-chapter"
      ? currentSpread.left.entityPath
      : currentSpread?.right?.kind === "chronicle-chapter"
      ? currentSpread.right.entityPath
      : undefined;

  const isTabActive = (tab: GrimoireTabDescriptor): boolean => {
    if (isChronicle && tab.entityPath) {
      return tab.entityPath === activeChapterEntityPath;
    }
    if (isChronicle && tab.section === "tales") {
      return activeTabSection === "tales";
    }
    return tab.section === activeTabSection || tab.id === activeTabSection;
  };

  const getTabLabel = (tab: GrimoireTabDescriptor): string => {
    if (tab.label) return tab.label;
    return t(`grimoire.tab.${tab.section}`);
  };

  const handleTouchStart = (evt: React.TouchEvent<HTMLDivElement>): void => {
    touchStartXRef.current = evt.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (evt: React.TouchEvent<HTMLDivElement>): void => {
    if (touchStartXRef.current === null) return;
    const endX = evt.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) < 52) return;
    if (delta < 0) {
      handleNextSpread();
    } else {
      handlePrevSpread();
    }
  };

  const toggleRevealSpoiler = (entityPath: string): void => {
    setRevealedSpoilers((prev) => ({
      ...prev,
      [entityPath]: !prev[entityPath],
    }));
  };

  const toggleRevealGmBlock = (pageId: string): void => {
    setRevealedGmBlocks((prev) => ({
      ...prev,
      [pageId]: !prev[pageId],
    }));
  };

  const briefModeLabel = (bm: SessionBriefMode): string => {
    switch (bm) {
      case "summary":
        return t("book.layer.summary");
      case "notes":
        return t("book.layer.notes");
      case "brief":
      default:
        return t("book.layer.brief");
    }
  };

  const renderSpoilerVeil = (page: GrimoirePage): React.ReactNode => {
    const key = page.entityPath ?? page.id;
    return (
      <div className="rvh-grimoire-spoiler-veil">
        <div className="rvh-spoiler-wax-seal">
          <IconLock size={22} />
        </div>
        <h3 className="rvh-spoiler-veil-title">
          {t("grimoire.spoiler.title")}
        </h3>
        <p className="rvh-spoiler-veil-sub">
          {t("grimoire.spoiler.subtitle")}
        </p>
        <button
          type="button"
          className="rvh-grimoire-reveal-btn"
          onClick={() => toggleRevealSpoiler(key)}
        >
          <IconEye size={14} />
          <span>{t("grimoire.spoiler.reveal")}</span>
        </button>
      </div>
    );
  };

  const renderTocPage = (page: GrimoirePage): React.ReactNode => {
    const groups = page.tocGroups ?? [];
    const isLeftToc = (page.tocColumnIndex ?? 0) === 0;
    const firstCampaignSessionPath = campaignEntities.sessions[0]?.path;
    const tocEyebrow = isCharacterChronicle
      ? [
          character?.className,
          character?.level !== undefined
            ? t("party.levelShort", { level: character.level })
            : undefined,
          campaign?.title || character?.campaign,
        ]
          .filter(Boolean)
          .join(" · ") || t("chronicle.toc.subtitleCharacter")
      : isCharacterBook
      ? [
          character?.className,
          character?.level !== undefined
            ? t("party.levelShort", { level: character.level })
            : undefined,
          campaign?.title || character?.campaign,
        ]
          .filter(Boolean)
          .join(" · ") || t("grimoire.toc.subtitleCharacter")
      : isChronicle
      ? t("chronicle.toc.subtitle")
      : `${campaign?.system ?? "RPG"}${campaign?.setting ? ` · ${campaign.setting}` : ""}`;

    return (
      <div className="rvh-grimoire-page-inner rvh-grimoire-page--toc">
        <div className="rvh-grimoire-running-head">
          <span>{ownerTitle.toUpperCase()}</span>
          <span>
            {(isChronicle
              ? t("chronicle.toc.title")
              : t("grimoire.toc.title")
            ).toUpperCase()}
          </span>
        </div>

        {isLeftToc ? (
          <header className="rvh-grimoire-toc-header">
            <span className="rvh-grimoire-toc-eyebrow">{tocEyebrow}</span>
            <h2 className="rvh-grimoire-toc-title">
              {isChronicle
                ? t("chronicle.toc.title")
                : t("grimoire.toc.title")}
            </h2>
            <div className="rvh-grimoire-ornament-rule" aria-hidden="true">
              <span />
              {isChronicle && !isCharacterBook ? (
                <IconFeather size={13} />
              ) : (
                <GrimoireEmblemIcon emblem={localConfig.emblem} size={13} />
              )}
              <span />
            </div>
          </header>
        ) : (
          <div className="rvh-grimoire-toc-cont-header">
            <span>
              {isChronicle
                ? book.totalWords > 0
                  ? t("chronicle.chapter.readingMeta", {
                      words: book.totalWords,
                      minutes: book.totalReadingMinutes,
                    })
                  : isCharacterChronicle
                  ? t("chronicle.toc.subtitleCharacter")
                  : t("chronicle.toc.subtitle")
                : isCharacterBook
                ? t("grimoire.toc.subtitleCharacter")
                : t("grimoire.toc.subtitle")}
            </span>
          </div>
        )}

        <div className="rvh-grimoire-toc-body">
          {groups.length === 0 ? (
            isLeftToc ? (
              isChronicle ? (
                <div className="rvh-chronicle-empty-state">
                  <div className="rvh-chronicle-empty-emblem">
                    {isCharacterBook ? (
                      <GrimoireEmblemIcon emblem={localConfig.emblem} size={26} />
                    ) : (
                      <IconFeather size={26} />
                    )}
                  </div>
                  <h3>{t("chronicle.toc.emptyTitle")}</h3>
                  <p>
                    {isCharacterChronicle
                      ? t("chronicle.toc.emptyBodyCharacter")
                      : t("chronicle.toc.emptyBody")}
                  </p>
                  {isCharacterChronicle && character ? (
                    <button
                      type="button"
                      className="rvh-grimoire-reveal-btn"
                      onClick={() => void openNote(character.path)}
                    >
                      <IconExternalLink size={13} />
                      <span>{t("chronicle.toc.openCharacterCta")}</span>
                    </button>
                  ) : firstCampaignSessionPath ? (
                    <button
                      type="button"
                      className="rvh-grimoire-reveal-btn"
                      onClick={() => void openNote(firstCampaignSessionPath)}
                    >
                      <IconExternalLink size={13} />
                      <span>{t("chronicle.toc.openSessionCta")}</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <p className="rvh-grimoire-muted-note">
                  {t("grimoire.toc.empty")}
                </p>
              )
            ) : (
              <div className="rvh-grimoire-blank-colophon">
                {isChronicle && !isCharacterBook ? (
                  <IconFeather size={28} />
                ) : (
                  <GrimoireEmblemIcon emblem={localConfig.emblem} size={28} />
                )}
                <span>
                  {t("grimoire.page.blankOrnament", {
                    campaign: ownerTitle,
                  })}
                </span>
              </div>
            )
          ) : (
            groups.map((group) => {
              const showSectionHeading =
                !isChronicle ||
                (isCharacterChronicle &&
                  (book.tocGroups.length > 1 || group.section === "tales"));
              const sectionHeadingLabel = isCharacterChronicle
                ? group.section === "tales"
                  ? t("chronicle.toc.sectionTales")
                  : t("chronicle.toc.sectionCampaign")
                : t(`grimoire.tab.${group.section}`);
              return (
                <section key={group.section} className="rvh-grimoire-toc-section">
                  {showSectionHeading && (
                    <h3 className="rvh-grimoire-toc-sec-heading">
                      {sectionHeadingLabel}
                    </h3>
                  )}
                  <ul className="rvh-grimoire-toc-list">
                    {group.entries.map((entry) => {
                      const isVeiled =
                        !gmViewEnabled && (entry.isSpoiler || entry.isGmOnly);
                      const chapterNumLabel = entry.chapterNumber
                        ? String(entry.chapterNumber).padStart(2, "0")
                        : undefined;
                      const isRedundantPrologueTitle =
                        entry.chapterKind === "prologue" &&
                        /^(pr[oó]logo|prologue)\b/i.test(entry.title.trim());
                      const chroniclePrefix =
                        entry.chapterKind === "prologue"
                          ? isRedundantPrologueTitle
                            ? undefined
                            : t("chronicle.toc.prologuePrefix")
                          : entry.chapterKind === "tale" && chapterNumLabel
                          ? t("chronicle.toc.talePrefix", {
                              num: chapterNumLabel,
                            })
                          : chapterNumLabel
                          ? t("chronicle.toc.chapterPrefix", {
                              num: chapterNumLabel,
                            })
                          : undefined;
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            className={
                              isChronicle
                                ? "rvh-grimoire-toc-row rvh-grimoire-toc-row--chapter"
                                : "rvh-grimoire-toc-row"
                            }
                            onClick={() => handleJumpToPageId(entry.pageId)}
                          >
                            <span className="rvh-grimoire-toc-entry-title">
                              {isVeiled && (
                                <span
                                  className="rvh-grimoire-toc-lock"
                                  title={t("grimoire.spoiler.badge")}
                                >
                                  <IconLock size={11} />
                                </span>
                              )}
                              {isChronicle && chroniclePrefix ? (
                                <span className="rvh-chronicle-toc-label">
                                  <span className="rvh-chronicle-toc-chap">
                                    {chroniclePrefix}
                                  </span>
                                  <span className="rvh-chronicle-toc-sep">—</span>
                                  <span>{entry.title}</span>
                                </span>
                              ) : (
                                <span>{entry.title}</span>
                              )}
                            </span>
                            <span
                              className="rvh-grimoire-toc-dots"
                              aria-hidden="true"
                            />
                            {isChronicle && entry.readingMinutes ? (
                              <span className="rvh-chronicle-toc-meta">
                                ~{entry.readingMinutes}m
                              </span>
                            ) : null}
                            <span className="rvh-grimoire-toc-pagenum">
                              {entry.pageNumber}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })
          )}
        </div>

        <footer className="rvh-grimoire-page-footer">
          <span>{page.romanNumeral ?? "i"}</span>
        </footer>
      </div>
    );
  };

  const renderEntityProfilePage = (page: GrimoirePage): React.ReactNode => {
    const entity = page.entity;
    if (!entity) return null;

    const veilKey = entity.path;
    const isVeiled =
      !gmViewEnabled &&
      (page.isSpoiler || page.isGmOnly) &&
      !revealedSpoilers[veilKey];

    const resolvedGallery: string[] = [];
    const seen = new Set<string>();
    const addImg = (ref: string | undefined): void => {
      if (!ref) return;
      const src = resolveImageSrc(ref, entity.path);
      if (src && !seen.has(src)) {
        seen.add(src);
        resolvedGallery.push(src);
      }
    };
    addImg(entity.cover);
    for (const img of entity.gallery) addImg(img);
    const heroImg = resolvedGallery[0];

    const quickFacts: { label: string; value: string; linkTarget?: string }[] =
      [];
    if (entity.type === "npc") {
      quickFacts.push({
        label: t("modal.field.status"),
        value: t(`npcStatus.${entity.status}`),
      });
      if (entity.role) {
        quickFacts.push({ label: t("modal.field.role"), value: entity.role });
      }
      if (entity.location) {
        quickFacts.push({
          label: t("modal.field.location"),
          value: entity.location,
          linkTarget: entity.location,
        });
      }
      if (entity.factions.length > 0) {
        quickFacts.push({
          label: t("modal.field.factions"),
          value: entity.factions.join(", "),
          linkTarget: entity.factions[0],
        });
      }
    } else if (entity.type === "pc") {
      if (entity.className) {
        const cls = entity.level
          ? `${entity.className} · ${t("party.levelShort", { level: entity.level })}`
          : entity.className;
        quickFacts.push({ label: t("modal.field.class"), value: cls });
      }
      if (entity.player) {
        quickFacts.push({
          label: t("modal.field.player"),
          value: entity.player,
        });
      }
      quickFacts.push({
        label: t("modal.field.status"),
        value: t(`npcStatus.${entity.status}`),
      });
      if (entity.factions.length > 0) {
        quickFacts.push({
          label: t("modal.field.factions"),
          value: entity.factions.join(", "),
          linkTarget: entity.factions[0],
        });
      }
    } else if (entity.type === "location") {
      quickFacts.push({
        label: t("modal.field.locationType"),
        value: t(`locationType.${entity.locationType}`),
      });
      if (entity.parent) {
        quickFacts.push({
          label: t("modal.field.parent"),
          value: entity.parent,
          linkTarget: entity.parent,
        });
      }
    } else if (entity.type === "lore") {
      if (entity.category) {
        quickFacts.push({
          label: t("modal.field.category"),
          value: entity.category,
        });
      }
      if (entity.related.length > 0) {
        quickFacts.push({
          label: t("modal.backlinks.related"),
          value: entity.related.join(", "),
          linkTarget: entity.related[0],
        });
      }
    } else if (entity.type === "item") {
      if (entity.rarity) {
        quickFacts.push({
          label: t("modal.field.rarity"),
          value: entity.rarity,
        });
      }
      if (entity.holder) {
        quickFacts.push({
          label: t("modal.field.holder"),
          value: entity.holder,
          linkTarget: entity.holder,
        });
      }
      if (entity.category) {
        quickFacts.push({
          label: t("modal.field.category"),
          value: entity.category,
        });
      }
    } else if (entity.type === "monster") {
      if (entity.creatureType) {
        quickFacts.push({
          label: t("modal.field.creatureType"),
          value: entity.creatureType,
        });
      }
      if (entity.cr) {
        quickFacts.push({
          label: t("modal.field.cr"),
          value: entity.cr,
        });
      }
      if (entity.system) {
        quickFacts.push({
          label: t("modal.field.system"),
          value: entity.system,
        });
      }
    }

    return (
      <div className="rvh-grimoire-page-inner rvh-grimoire-page--profile">
        <div className="rvh-grimoire-running-head">
          <span>{page.runningHeader}</span>
          {(page.isSpoiler || page.isGmOnly) && (
            <span className="rvh-grimoire-secret-tag">
              {page.isGmOnly
                ? t("workspace.gmOnlyBadge")
                : t("grimoire.spoiler.badge")}
            </span>
          )}
        </div>

        {isVeiled ? (
          renderSpoilerVeil(page)
        ) : (
          <div className="rvh-grimoire-profile-scroll">
            {heroImg && (
              <div className="rvh-grimoire-portrait-wrap">
                <button
                  type="button"
                  className="rvh-grimoire-portrait-btn"
                  onClick={() =>
                    setLightbox({
                      images: resolvedGallery,
                      index: 0,
                      title: entity.title,
                    })
                  }
                  title={t("action.openGallery")}
                >
                  <img
                    src={heroImg}
                    alt={entity.title}
                    className="rvh-grimoire-portrait-img"
                  />
                  {resolvedGallery.length > 1 && (
                    <span className="rvh-grimoire-portrait-badge">
                      <IconImage size={11} />
                      <span>1/{resolvedGallery.length}</span>
                    </span>
                  )}
                </button>
              </div>
            )}

            <header className="rvh-grimoire-entity-header">
              <span className="rvh-grimoire-entity-eyebrow">
                {t(`entityType.${entity.type}`)}
                {entity.type === "npc" && (
                  <span
                    className={`rvh-grimoire-status-dot rvh-status--${entity.status}`}
                  >
                    <NpcStatusIcon status={entity.status} size={11} />
                    <span>{t(`npcStatus.${entity.status}`)}</span>
                  </span>
                )}
              </span>
              <h2 className="rvh-grimoire-entity-name">{entity.title}</h2>
              <div className="rvh-grimoire-entity-rule" aria-hidden="true" />
            </header>

            {quickFacts.length > 0 && (
              <section className="rvh-grimoire-facts-box">
                <h3 className="rvh-grimoire-mini-heading">
                  {t("grimoire.profile.quickSheet")}
                </h3>
                <dl className="rvh-grimoire-facts-grid">
                  {quickFacts.map((fact) => (
                    <div key={fact.label} className="rvh-grimoire-fact-row">
                      <dt>{fact.label}</dt>
                      <dd>
                        {fact.linkTarget ? (
                          <button
                            type="button"
                            className="rvh-grimoire-inline-link"
                            onClick={() => {
                              if (
                                !handleJumpToEntityByName(
                                  fact.linkTarget ?? ""
                                )
                              ) {
                                void openNote(entity.path);
                              }
                            }}
                          >
                            {fact.value}
                          </button>
                        ) : (
                          fact.value
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {!gmViewEnabled &&
              (page.isSpoiler || page.isGmOnly) &&
              revealedSpoilers[veilKey] && (
                <button
                  type="button"
                  className="rvh-grimoire-rehide-btn"
                  onClick={() => toggleRevealSpoiler(veilKey)}
                >
                  <IconEyeOff size={12} />
                  <span>{t("grimoire.spoiler.hide")}</span>
                </button>
              )}
          </div>
        )}

        <footer className="rvh-grimoire-page-footer">
          <span>{t("grimoire.page.footer", { page: page.pageNumber })}</span>
        </footer>
      </div>
    );
  };

  const renderChronicleChapterPage = (
    page: GrimoirePage,
    side: "left" | "right"
  ): React.ReactNode => {
    const veilKey = page.entityPath ?? page.id;
    const isVeiled =
      !gmViewEnabled &&
      (page.isSpoiler || page.isGmOnly) &&
      !revealedSpoilers[veilKey];

    const session = page.entity?.type === "session" ? page.entity : undefined;
    const isOpener = Boolean(page.isChapterOpener);
    const hasContinuation =
      page.partIndex !== undefined &&
      page.partTotal !== undefined &&
      page.partIndex < page.partTotal - 1;
    const gmSecretRevealed = Boolean(revealedGmBlocks[page.id]);
    const chapNum = String(page.chapterNumber ?? 1).padStart(2, "0");
    const chapterEyebrow =
      page.chapterKind === "prologue"
        ? t("chronicle.chapter.prologueEyebrow")
        : page.chapterKind === "tale"
        ? page.chapterNumber
          ? t("chronicle.chapter.taleEyebrow", { num: chapNum })
          : t("chronicle.chapter.prologueEyebrow")
        : t("chronicle.chapter.eyebrow", { num: chapNum });
    const rawChapterDate = page.chapterDate ?? session?.date;
    const formattedDate = rawChapterDate
      ? formatDisplayDate(rawChapterDate, lang)
      : "";

    // Literary book running headers: Left page = Book Title, Right page = Chapter Title
    const runningLeft =
      side === "left"
        ? ownerTitle.toUpperCase()
        : `${chapterEyebrow} · ${page.title.toUpperCase()}`;

    return (
      <div
        className={[
          "rvh-grimoire-page-inner",
          "rvh-grimoire-page--chronicle",
          isOpener ? "rvh-chronicle-opener" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="rvh-grimoire-running-head rvh-chronicle-running-head">
          <span>{runningLeft}</span>
          {page.partTotal && page.partTotal > 1 && (
            <span className="rvh-grimoire-part-indicator">
              {(page.partIndex ?? 0) + 1}/{page.partTotal}
            </span>
          )}
        </div>

        {isVeiled ? (
          renderSpoilerVeil(page)
        ) : (
          <div className="rvh-grimoire-prose-scroll rvh-chronicle-prose-scroll">
            {isOpener && (
              <header className="rvh-chronicle-chapter-header">
                <span className="rvh-chronicle-chapter-num">
                  {chapterEyebrow}
                </span>
                <h2 className="rvh-chronicle-chapter-title">{page.title}</h2>
                <div className="rvh-chronicle-chapter-meta">
                  {page.chapterSubtitle && <span>{page.chapterSubtitle}</span>}
                  {page.chapterSubtitle && (formattedDate || page.readingMinutes) ? (
                    <span>·</span>
                  ) : null}
                  {formattedDate && <span>{formattedDate}</span>}
                  {formattedDate && page.readingMinutes ? <span>·</span> : null}
                  {page.wordCount && page.readingMinutes ? (
                    <span>
                      {t("chronicle.chapter.readingMeta", {
                        words: page.wordCount,
                        minutes: page.readingMinutes,
                      })}
                    </span>
                  ) : null}
                </div>
                <div
                  className="rvh-grimoire-ornament-rule rvh-chronicle-ornament"
                  aria-hidden="true"
                >
                  <span />
                  {isCharacterBook ? (
                    <GrimoireEmblemIcon emblem={localConfig.emblem} size={13} />
                  ) : (
                    <IconFeather size={12} />
                  )}
                  <span />
                </div>
              </header>
            )}

            {page.markdown && page.markdown.trim().length > 0 ? (
              <MarkdownBody
                markdown={page.markdown}
                sourcePath={page.entityPath ?? ownerPath}
                className="rvh-grimoire-markdown rvh-chronicle-markdown"
                onInternalLinkClick={handleJumpToEntityByName}
                enableInlineSpoilers={true}
              />
            ) : (
              <p className="rvh-grimoire-muted-note">
                {t("grimoire.page.noBody")}
              </p>
            )}

            {page.hasHiddenGmSecrets && page.hiddenGmSecretsMarkdown && (
              <div className="rvh-grimoire-gm-secret-box">
                {gmSecretRevealed ? (
                  <>
                    <div className="rvh-grimoire-gm-secret-bar">
                      <span className="rvh-grimoire-gm-secret-label">
                        <IconUnlock size={12} />
                        <span>{t("book.gmSecret")}</span>
                      </span>
                      <button
                        type="button"
                        className="rvh-grimoire-gm-toggle-btn"
                        onClick={() => toggleRevealGmBlock(page.id)}
                      >
                        <IconEyeOff size={12} />
                        <span>{t("grimoire.spoiler.hide")}</span>
                      </button>
                    </div>
                    <MarkdownBody
                      markdown={page.hiddenGmSecretsMarkdown}
                      sourcePath={page.entityPath ?? ownerPath}
                      className="rvh-grimoire-markdown rvh-chronicle-markdown rvh-grimoire-markdown--secret"
                      onInternalLinkClick={handleJumpToEntityByName}
                      enableInlineSpoilers={true}
                    />
                  </>
                ) : (
                  <button
                    type="button"
                    className="rvh-grimoire-gm-veil-btn"
                    onClick={() => toggleRevealGmBlock(page.id)}
                  >
                    <IconLock size={14} />
                    <span className="rvh-grimoire-gm-veil-text">
                      <strong>{t("grimoire.spoiler.gmBlockTitle")}</strong>
                      <span>{t("grimoire.spoiler.gmBlockReveal")}</span>
                    </span>
                  </button>
                )}
              </div>
            )}

            {hasContinuation && (
              <div className="rvh-grimoire-continues">
                {t("grimoire.page.continues")}
              </div>
            )}
          </div>
        )}

        <footer className="rvh-grimoire-page-footer">
          <span>{page.pageNumber}</span>
        </footer>
      </div>
    );
  };

  const renderMarkdownContentPage = (page: GrimoirePage): React.ReactNode => {
    const veilKey = page.entityPath ?? page.id;
    const isVeiled =
      !gmViewEnabled &&
      (page.isSpoiler || page.isGmOnly) &&
      !revealedSpoilers[veilKey];

    const isSessionFirst =
      page.kind === "session-page" && (page.partIndex ?? 0) === 0;
    const isSessionLast =
      page.kind === "session-page" &&
      (page.partIndex ?? 0) === (page.partTotal ?? 1) - 1;
    const session = page.entity?.type === "session" ? page.entity : undefined;
    const isSatelliteFirst =
      page.kind === "satellite-page" && (page.partIndex ?? 0) === 0;
    const isLoreFirst =
      page.kind === "entity-lore" && (page.partIndex ?? 0) === 0;
    const isLoreLast =
      page.kind === "entity-lore" &&
      (page.partIndex ?? 0) === (page.partTotal ?? 1) - 1;
    const hasContinuation =
      page.partIndex !== undefined &&
      page.partTotal !== undefined &&
      page.partIndex < page.partTotal - 1;
    const gmSecretRevealed = Boolean(revealedGmBlocks[page.id]);

    // P0 Fix: strictly deduplicated connection chips by normalized entity path
    const loreBacklinks =
      isLoreLast && page.entity
        ? index.backlinksByPath[page.entity.path]
        : undefined;
    const loreConnections = collectUniqueBacklinkConnections(loreBacklinks, {
      gmViewEnabled,
      limit: 8,
      excludePath: page.entity?.path,
    });

    return (
      <div className="rvh-grimoire-page-inner rvh-grimoire-page--content">
        <div className="rvh-grimoire-running-head">
          <span>{page.runningHeader}</span>
          {page.partTotal && page.partTotal > 1 && (
            <span className="rvh-grimoire-part-indicator">
              {(page.partIndex ?? 0) + 1}/{page.partTotal}
            </span>
          )}
        </div>

        {isVeiled ? (
          renderSpoilerVeil(page)
        ) : (
          <div className="rvh-grimoire-prose-scroll">
            {isSessionFirst && session && (
              <header className="rvh-grimoire-session-header">
                <div className="rvh-grimoire-session-eyebrow">
                  <span>
                    {session.chapter ||
                      `${t("entityType.session")} ${String(session.number || 0).padStart(2, "0")}`}
                  </span>
                  {session.act && (
                    <>
                      <span>·</span>
                      <span>{session.act}</span>
                    </>
                  )}
                  {session.date && (
                    <>
                      <span>·</span>
                      <span>{formatDisplayDate(session.date, lang)}</span>
                    </>
                  )}
                </div>
                <h2 className="rvh-grimoire-session-title">{session.title}</h2>
                {session.locations.length > 0 && (
                  <div className="rvh-grimoire-loc-row">
                    {session.locations.map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        className="rvh-grimoire-loc-chip"
                        onClick={() => handleJumpToEntityByName(loc)}
                      >
                        <IconMapPin size={10} />
                        <span>{loc}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div className="rvh-grimoire-entity-rule" aria-hidden="true" />
              </header>
            )}

            {isSatelliteFirst && (
              <header className="rvh-grimoire-session-header">
                <div className="rvh-grimoire-session-eyebrow">
                  <span>
                    {t(`party.satelliteKind.${page.satelliteKind ?? "notes"}`)}
                  </span>
                </div>
                <h2 className="rvh-grimoire-session-title">{page.title}</h2>
                <div className="rvh-grimoire-entity-rule" aria-hidden="true" />
              </header>
            )}

            {isLoreFirst && (
              <div className="rvh-grimoire-lore-heading">
                <span>{t("grimoire.profile.biography")}</span>
              </div>
            )}

            {page.markdown && page.markdown.trim().length > 0 ? (
              <MarkdownBody
                markdown={page.markdown}
                sourcePath={page.entityPath ?? ownerPath}
                className="rvh-grimoire-markdown"
                onInternalLinkClick={handleJumpToEntityByName}
                enableInlineSpoilers={true}
              />
            ) : (
              <p className="rvh-grimoire-muted-note">
                {page.kind === "session-page" && page.hasFullChronicle
                  ? t("book.briefEmptyFallback")
                  : t("grimoire.page.noBody")}
              </p>
            )}

            {/* Hidden GM-Secret Revealable Block in Table Mode */}
            {page.hasHiddenGmSecrets && page.hiddenGmSecretsMarkdown && (
              <div className="rvh-grimoire-gm-secret-box">
                {gmSecretRevealed ? (
                  <>
                    <div className="rvh-grimoire-gm-secret-bar">
                      <span className="rvh-grimoire-gm-secret-label">
                        <IconUnlock size={12} />
                        <span>{t("book.gmSecret")}</span>
                      </span>
                      <button
                        type="button"
                        className="rvh-grimoire-gm-toggle-btn"
                        onClick={() => toggleRevealGmBlock(page.id)}
                      >
                        <IconEyeOff size={12} />
                        <span>{t("grimoire.spoiler.hide")}</span>
                      </button>
                    </div>
                    <MarkdownBody
                      markdown={page.hiddenGmSecretsMarkdown}
                      sourcePath={page.entityPath ?? ownerPath}
                      className="rvh-grimoire-markdown rvh-grimoire-markdown--secret"
                      onInternalLinkClick={handleJumpToEntityByName}
                      enableInlineSpoilers={true}
                    />
                  </>
                ) : (
                  <button
                    type="button"
                    className="rvh-grimoire-gm-veil-btn"
                    onClick={() => toggleRevealGmBlock(page.id)}
                  >
                    <IconLock size={14} />
                    <span className="rvh-grimoire-gm-veil-text">
                      <strong>{t("grimoire.spoiler.gmBlockTitle")}</strong>
                      <span>{t("grimoire.spoiler.gmBlockReveal")}</span>
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Subtle literary link from Cadernos session -> Crônica chapter */}
            {isSessionLast &&
              session &&
              page.hasFullChronicle &&
              onOpenInChronicle && (
                <div className="rvh-grimoire-chronicle-link-wrap">
                  <button
                    type="button"
                    className="rvh-grimoire-chronicle-link"
                    onClick={() => onOpenInChronicle(session.path)}
                  >
                    <IconFeather size={13} />
                    <span>{t("chronicle.notebookLinkHint")}</span>
                  </button>
                </div>
              )}

            {loreConnections.length > 0 && (
              <section className="rvh-grimoire-connections-box">
                <h3 className="rvh-grimoire-mini-heading">
                  {t("grimoire.profile.connections")}
                </h3>
                <div className="rvh-grimoire-conn-pills">
                  {loreConnections.map((ref) => (
                    <button
                      key={ref.path}
                      type="button"
                      className="rvh-grimoire-conn-pill"
                      onClick={() => {
                        if (!handleJumpToEntityByPath(ref.path)) {
                          void openNote(ref.path);
                        }
                      }}
                    >
                      <span>{ref.title}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {hasContinuation && (
              <div className="rvh-grimoire-continues">
                {t("grimoire.page.continues")}
              </div>
            )}
          </div>
        )}

        <footer className="rvh-grimoire-page-footer">
          <span>{t("grimoire.page.footer", { page: page.pageNumber })}</span>
        </footer>
      </div>
    );
  };

  const renderLeafContent = (
    page: GrimoirePage | null,
    side: "left" | "right"
  ): React.ReactNode => {
    if (!page) {
      return (
        <div className="rvh-grimoire-page-inner rvh-grimoire-page--blank">
          <div className="rvh-grimoire-blank-colophon">
            {isChronicle && !isCharacterBook ? (
              <IconFeather size={30} />
            ) : (
              <GrimoireEmblemIcon emblem={localConfig.emblem} size={30} />
            )}
            <span>
              {t("grimoire.page.blankOrnament", { campaign: ownerTitle })}
            </span>
          </div>
        </div>
      );
    }

    switch (page.kind) {
      case "toc":
        return renderTocPage(page);
      case "entity-profile":
        return renderEntityProfilePage(page);
      case "chronicle-chapter":
        return renderChronicleChapterPage(page, side);
      case "session-page":
      case "entity-lore":
      case "satellite-page":
        return renderMarkdownContentPage(page);
      default:
        return null;
    }
  };

  const activeStudioConfig: GrimoireConfig =
    customizerOpen && draftConfig ? draftConfig : localConfig;

  const studioHasChanges = useMemo(() => {
    if (!customizerOpen || !draftConfig) return false;
    return (
      draftConfig.coverColor.toLowerCase() !==
        localConfig.coverColor.toLowerCase() ||
      draftConfig.cornerStyle !== localConfig.cornerStyle ||
      draftConfig.claspStyle !== localConfig.claspStyle ||
      draftConfig.emblem !== localConfig.emblem ||
      draftConfig.paperStyle !== localConfig.paperStyle ||
      (draftConfig.coverImage ?? "") !== (localConfig.coverImage ?? "")
    );
  }, [customizerOpen, draftConfig, localConfig]);

  const openStudio = useCallback(() => {
    setDraftConfig({ ...localConfig });
    setStudioPreviewMode("closed");
    setEyedropperActive(false);
    setLoupeState(null);
    setCustomizerOpen(true);
  }, [localConfig]);

  const discardStudioAndClose = useCallback(
    (returnToBook: boolean) => {
      setDraftConfig(null);
      setEyedropperActive(false);
      setLoupeState(null);
      setCustomizerOpen(false);
      if (returnToBook) {
        navigateToSpread(returnSpreadRef.current, "next");
      }
    },
    [navigateToSpread]
  );

  const handleSaveStudio = useCallback(async () => {
    if (!draftConfig) return;
    await persistGrimoireConfig(draftConfig);
    setDraftConfig(null);
    setEyedropperActive(false);
    setLoupeState(null);
  }, [draftConfig, persistGrimoireConfig]);

  const grimoireStyle = useMemo(
    () =>
      ({
        "--rvh-grimoire-cover": activeStudioConfig.coverColor,
        "--rvh-g-font-scale": String(fontScale),
      }) as React.CSSProperties,
    [activeStudioConfig.coverColor, fontScale]
  );

  const adjustFontScale = useCallback(
    (delta: number) => {
      const next =
        Math.round(Math.min(1.35, Math.max(0.85, fontScale + delta)) * 100) /
        100;
      if (next !== fontScale) {
        void updateSettings({ grimoireFontScale: next });
      }
    },
    [fontScale, updateSettings]
  );

  const isCoverView = Boolean(currentSpread?.isCover) && coverPhase !== "closing";

  const activeFlip = coverPhase === "idle" ? flipState : null;

  const staticLeftPage = useMemo<GrimoirePage | null>(() => {
    if (activeFlip && !activeFlip.settling) {
      if (singlePageMode) {
        return activeFlip.direction === "next"
          ? activeFlip.toSpread.left
          : activeFlip.fromSpread.left;
      }
      return activeFlip.direction === "next"
        ? activeFlip.fromSpread.left
        : activeFlip.toSpread.left;
    }
    return currentSpread?.left ?? null;
  }, [activeFlip, singlePageMode, currentSpread]);

  const staticRightPage = useMemo<GrimoirePage | null>(() => {
    if (singlePageMode) return null;
    if (activeFlip && !activeFlip.settling) {
      return activeFlip.direction === "next"
        ? activeFlip.toSpread.right
        : activeFlip.fromSpread.right;
    }
    return currentSpread?.right ?? null;
  }, [activeFlip, singlePageMode, currentSpread]);

  const chronicleCoverSubtitle =
    book.totalChapters === 1
      ? t("shelf.chronicle.coverSubtitleSingular")
      : book.totalChapters > 1
      ? t("shelf.chronicle.coverSubtitle", { chapters: book.totalChapters })
      : t("shelf.chronicle.noChaptersBadge");

  const resolvedCoverImageUrl = useMemo(
    () => resolveImageSrc(activeStudioConfig.coverImage, ownerPath),
    [resolveImageSrc, activeStudioConfig.coverImage, ownerPath]
  );

  // Prepare offscreen canvas when eyedropper is active so we can sample exact cover pixels
  useEffect(() => {
    if (!eyedropperActive || !resolvedCoverImageUrl) {
      eyedropperCanvasRef.current = null;
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      try {
        const w = 320;
        const h = Math.max(
          1,
          Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w)
        );
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        eyedropperCanvasRef.current = canvas;
      } catch {
        eyedropperCanvasRef.current = null;
      }
    };
    img.src = resolvedCoverImageUrl;

    const onKeyDown = (evt: KeyboardEvent): void => {
      if (evt.key === "Escape") {
        setEyedropperActive(false);
        setLoupeState(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [eyedropperActive, resolvedCoverImageUrl]);

  const coverTitleId = `rvh-cover-title-${ownerSlug}`;

  const coverEyebrow = isCharacterChronicle
    ? campaign?.title ||
      character?.campaign ||
      t("shelf.chronicle.characterBadge")
    : isCharacterBook
    ? campaign?.title ||
      character?.campaign ||
      t("shelf.characters.journalBadge")
    : isChronicle
    ? t("chronicle.toc.subtitle")
    : campaign?.system ?? "RPG";

  const coverSubtitle = isCharacterChronicle
    ? book.totalChapters > 0
      ? chronicleCoverSubtitle
      : [
          character?.className,
          character?.level !== undefined
            ? t("party.levelShort", { level: character.level })
            : undefined,
        ]
          .filter(Boolean)
          .join(" · ") || chronicleCoverSubtitle
    : isCharacterBook
    ? [
        character?.className,
        character?.level !== undefined
          ? t("party.levelShort", { level: character.level })
          : undefined,
      ]
        .filter(Boolean)
        .join(" · ") || character?.player
    : isChronicle
    ? chronicleCoverSubtitle
    : campaign?.setting || undefined;

  const coverFooter: React.ReactNode = isChronicle ? (
    book.totalWords > 0 ? (
      <>
        <span>{t("shelf.chronicle.words", { words: book.totalWords })}</span>
        <span>·</span>
        <span>
          {t("shelf.chronicle.readingTime", {
            minutes: book.totalReadingMinutes,
          })}
        </span>
      </>
    ) : (
      <span>{t("shelf.chronicle.noChaptersBadge")}</span>
    )
  ) : isCharacterBook ? (
    <>
      <span>
        {t("grimoire.cover.pagesCount", { count: book.totalContentPages })}
      </span>
      {campaignEntities.sessions.length > 0 && (
        <>
          <span>·</span>
          <span>
            {t("storefront.kpi.sessions")}: {campaignEntities.sessions.length}
          </span>
        </>
      )}
    </>
  ) : (
    <>
      <span>
        {t("storefront.kpi.sessions")}: {campaignEntities.sessions.length}
      </span>
      <span>·</span>
      <span>
        {t("grimoire.cover.pagesCount", { count: book.totalContentPages })}
      </span>
    </>
  );

  return (
    <div
      ref={rootRef}
      className={[
        "rvh-grimoire-root",
        "rvh-grimoire-root--immersive",
        isChronicle
          ? "rvh-grimoire-root--chronicle"
          : "rvh-grimoire-root--notebook",
        singlePageMode ? "rvh-grimoire-root--single" : "",
        autoSinglePage ? "rvh-grimoire-root--compact-bar" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-paper={activeStudioConfig.paperStyle}
      data-corners={activeStudioConfig.cornerStyle}
      style={grimoireStyle}
    >
      {/* Single Slim Immersive Utility Bar (~42px) */}
      <div className="rvh-grimoire-topbar rvh-grimoire-topbar--slim">
        <div className="rvh-grimoire-topbar-left">
          <button
            type="button"
            className="rvh-btn rvh-btn--ghost rvh-btn--sm rvh-slim-shelf-btn"
            onClick={() => {
              if (!isCoverView && spreadIndex > 0) {
                navigateToSpread(0, "prev");
              } else {
                setDraftConfig(null);
                setEyedropperActive(false);
                setLoupeState(null);
                setCustomizerOpen(false);
                onBackToShelf();
              }
            }}
          >
            <IconChevronLeft size={13} />
            <span>{t("nav.backToShelf")}</span>
          </button>

          {onTogglePinDefault && (
            <button
              type="button"
              className={
                isPinnedDefault
                  ? "rvh-btn rvh-btn--ghost rvh-btn--sm rvh-grimoire-pin-btn rvh-grimoire-pin-btn--active"
                  : "rvh-btn rvh-btn--ghost rvh-btn--sm rvh-grimoire-pin-btn"
              }
              onClick={onTogglePinDefault}
              title={
                isPinnedDefault ? t("pin.bookPinned") : t("pin.bookDefault")
              }
              aria-pressed={isPinnedDefault}
            >
              <IconPin size={13} />
              {!autoSinglePage && (
                <span>
                  {isPinnedDefault ? t("pin.shortPinned") : t("pin.shortPin")}
                </span>
              )}
            </button>
          )}

          {activeBriefModes && !isCoverView && (
            <div
              className="rvh-segmented rvh-layer-switcher"
              role="tablist"
            >
              <span className="rvh-layer-icon" aria-hidden="true">
                <IconLayers size={12} />
              </span>
              {activeBriefModes.map((bm) => (
                <button
                  key={bm}
                  type="button"
                  role="tab"
                  aria-selected={briefMode === bm}
                  className={
                    briefMode === bm
                      ? "rvh-seg-btn rvh-seg-btn--active"
                      : "rvh-seg-btn"
                  }
                  onClick={() => setBriefMode(bm)}
                >
                  {briefModeLabel(bm)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rvh-grimoire-topbar-right">
          {/* Quick Font Scale Control (A- / A / A+) */}
          {!isCoverView && (
            <div
              className="rvh-segmented rvh-grimoire-font-switch"
              role="group"
            >
              <button
                type="button"
                className="rvh-seg-btn"
                onClick={() => adjustFontScale(-0.1)}
                disabled={fontScale <= 0.85}
                title={t("grimoire.font.smaller")}
                aria-label={t("grimoire.font.smaller")}
              >
                A-
              </button>
              <button
                type="button"
                className={
                  fontScale === 1
                    ? "rvh-seg-btn rvh-seg-btn--active"
                    : "rvh-seg-btn"
                }
                onClick={() => void updateSettings({ grimoireFontScale: 1 })}
                title={t("grimoire.font.reset")}
              >
                {Math.round(fontScale * 100)}%
              </button>
              <button
                type="button"
                className="rvh-seg-btn"
                onClick={() => adjustFontScale(0.1)}
                disabled={fontScale >= 1.35}
                title={t("grimoire.font.larger")}
                aria-label={t("grimoire.font.larger")}
              >
                A+
              </button>
            </div>
          )}

          {/* 1 Page / 2 Pages Toggle (Desktop) */}
          {!autoSinglePage && !isCoverView && (
            <button
              type="button"
              className="rvh-btn rvh-btn--secondary rvh-btn--sm rvh-grimoire-layout-toggle"
              onClick={() =>
                setManualSinglePage((prev) => (prev === true ? false : true))
              }
              title={t("grimoire.layout.toggleTitle")}
            >
              <IconLayoutColumns size={13} />
              <span>
                {singlePageMode
                  ? t("grimoire.layout.twoPages")
                  : t("grimoire.layout.onePage")}
              </span>
            </button>
          )}

          {(!isCoverView || customizerOpen) && (
            <button
              type="button"
              className={
                customizerOpen && isCoverView
                  ? "rvh-btn rvh-btn--sm rvh-grimoire-studio-toggle rvh-grimoire-studio-toggle--active"
                  : "rvh-btn rvh-btn--secondary rvh-btn--sm rvh-grimoire-studio-toggle"
              }
              onClick={() => {
                if (!isCoverView) {
                  returnSpreadRef.current = spreadIndex > 0 ? spreadIndex : 1;
                  cancelCoverAnimation();
                  cancelFlipAnimation();
                  activePageIdRef.current = "grimoire:cover";
                  setSpreadIndex(0);
                  openStudio();
                } else {
                  discardStudioAndClose(true);
                }
              }}
              title={
                customizerOpen && isCoverView
                  ? t("grimoire.closeStudio")
                  : t("grimoire.customizer.title")
              }
              aria-label={
                customizerOpen && isCoverView
                  ? t("grimoire.closeStudio")
                  : t("grimoire.customizer.title")
              }
            >
              <IconPalette size={13} />
              {!autoSinglePage && (
                <span>
                  {customizerOpen && isCoverView
                    ? t("grimoire.closeStudio")
                    : t("action.edit")}
                </span>
              )}
            </button>
          )}

          {character?.isMine && (
            <>
              <button
                type="button"
                className="rvh-btn rvh-btn--secondary rvh-btn--sm"
                onClick={() => plugin.openBackpackModal(character.path)}
                title={t("sheets.action.openBackpackTitle")}
                aria-label={t("sheets.action.openBackpackTitle")}
              >
                <IconBackpack size={13} />
                {!autoSinglePage && (
                  <span>{t("sheets.action.openBackpack")}</span>
                )}
              </button>
              <button
                type="button"
                className="rvh-btn rvh-btn--secondary rvh-btn--sm rvh-grimoire-sheet-btn"
                onClick={() => void plugin.activateSheetsView(character.path)}
                title={t("sheets.action.openFromDiaryTitle")}
                aria-label={t("sheets.action.openFromDiaryTitle")}
              >
                <IconShield size={13} />
                {!autoSinglePage && <span>{t("sheets.action.openFromDiary")}</span>}
              </button>
            </>
          )}

          <button
            type="button"
            className="rvh-btn rvh-btn--secondary rvh-btn--sm rvh-grimoire-open-note-btn"
            onClick={() => void openNote(activeNotePath)}
            title={t("action.openNote")}
            aria-label={t("action.openNote")}
          >
            <IconExternalLink size={13} />
            {!autoSinglePage && <span>{t("action.openNote")}</span>}
          </button>
        </div>
      </div>

      {/* Main Desk / Book Stage */}
      <div
        className={
          isCoverView
            ? "rvh-grimoire-desk rvh-grimoire-desk--cover"
            : "rvh-grimoire-desk rvh-grimoire-desk--open"
        }
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {isCoverView ? (
          /* ================= SCREEN 0: 3D CLOSED BOOK COVER ================= */
          <div
            className={
              customizerOpen
                ? "rvh-grimoire-cover-stage rvh-grimoire-cover-stage--with-studio"
                : "rvh-grimoire-cover-stage"
            }
          >
            <div className="rvh-grimoire-cover-column">
              {customizerOpen && studioPreviewMode === "open" ? (
                /* Live Miniature Open-Book Preview (Hardcover Binding + Paper Style) */
                <div
                  className="rvh-studio-open-preview"
                  data-paper={activeStudioConfig.paperStyle}
                  style={
                    {
                      "--rvh-grimoire-cover": activeStudioConfig.coverColor,
                    } as React.CSSProperties
                  }
                >
                  <div className="rvh-studio-open-board">
                    <div className="rvh-studio-open-spread">
                      <div className="rvh-studio-open-page rvh-studio-open-page--left">
                        <div className="rvh-studio-open-running">
                          <span>{ownerTitle.toUpperCase()}</span>
                          <span>{t("grimoire.tab.toc").toUpperCase()}</span>
                        </div>
                        <div className="rvh-studio-open-eyebrow">
                          {coverEyebrow}
                        </div>
                        <div className="rvh-studio-open-heading">
                          {t("grimoire.toc.title")}
                        </div>
                        <div className="rvh-studio-open-rule" />
                        <div className="rvh-studio-open-lines">
                          <span className="rvh-studio-open-line" />
                          <span className="rvh-studio-open-line rvh-studio-open-line--short" />
                          <span className="rvh-studio-open-line" />
                          <span className="rvh-studio-open-line rvh-studio-open-line--mid" />
                        </div>
                        <span className="rvh-studio-open-folio">i</span>
                      </div>
                      <div className="rvh-studio-open-gutter" aria-hidden="true" />
                      <div className="rvh-studio-open-page rvh-studio-open-page--right">
                        <div className="rvh-studio-open-running">
                          <span>{ownerTitle.toUpperCase()}</span>
                          <span>
                            {t(
                              `grimoire.paper.${activeStudioConfig.paperStyle}`
                            ).toUpperCase()}
                          </span>
                        </div>
                        <div className="rvh-studio-open-ornament">
                          <GrimoireEmblemIcon
                            emblem={activeStudioConfig.emblem}
                            size={24}
                          />
                        </div>
                        <div className="rvh-studio-open-caption">
                          {t("grimoire.page.blankOrnament", {
                            campaign: ownerTitle,
                          })}
                        </div>
                        <span className="rvh-studio-open-folio">ii</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <article
                  className={[
                    "rvh-grimoire-cover-3d",
                    isChronicle ? "rvh-grimoire-cover-3d--chronicle" : "",
                    resolvedCoverImageUrl
                      ? "rvh-grimoire-cover-3d--custom-image"
                      : "",
                    eyedropperActive ? "rvh-grimoire-cover-3d--eyedropper" : "",
                    `rvh-cover-corners--${activeStudioConfig.cornerStyle}`,
                    `rvh-cover-clasp--${activeStudioConfig.claspStyle}`,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  role="button"
                  tabIndex={0}
                  onMouseMove={(evt) => {
                    if (!eyedropperActive || !eyedropperCanvasRef.current) return;
                    const rect = evt.currentTarget.getBoundingClientRect();
                    const relX = Math.max(
                      0,
                      Math.min(1, (evt.clientX - rect.left) / rect.width)
                    );
                    const relY = Math.max(
                      0,
                      Math.min(1, (evt.clientY - rect.top) / rect.height)
                    );
                    const canvas = eyedropperCanvasRef.current;
                    const ctx = canvas.getContext("2d", {
                      willReadFrequently: true,
                    });
                    if (!ctx) return;
                    const px = Math.min(
                      canvas.width - 1,
                      Math.floor(relX * canvas.width)
                    );
                    const py = Math.min(
                      canvas.height - 1,
                      Math.floor(relY * canvas.height)
                    );
                    try {
                      const pixel = ctx.getImageData(px, py, 1, 1).data;
                      const hex = rgbToHex(pixel[0], pixel[1], pixel[2]);
                      setLoupeState({
                        x: evt.clientX - rect.left,
                        y: evt.clientY - rect.top,
                        hex,
                      });
                    } catch {
                      // Ignore canvas read error
                    }
                  }}
                  onMouseLeave={() => {
                    if (eyedropperActive) setLoupeState(null);
                  }}
                  onClick={(evt) => {
                    if (eyedropperActive) {
                      evt.stopPropagation();
                      if (loupeState?.hex) {
                        setDraftConfig({
                          ...activeStudioConfig,
                          coverColor: loupeState.hex,
                        });
                      }
                      setEyedropperActive(false);
                      setLoupeState(null);
                      return;
                    }
                    discardStudioAndClose(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape" && eyedropperActive) {
                      setEyedropperActive(false);
                      setLoupeState(null);
                      return;
                    }
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      discardStudioAndClose(true);
                    }
                  }}
                  aria-labelledby={coverTitleId}
                >
                  <GrimoireCoverArt
                    variant="closed"
                    config={activeStudioConfig}
                    coverImageUrl={resolvedCoverImageUrl}
                    isChronicle={isChronicle}
                    eyebrow={coverEyebrow}
                    title={ownerTitle}
                    titleId={coverTitleId}
                    subtitle={coverSubtitle}
                    footer={coverFooter}
                  />

                  {eyedropperActive && loupeState && (
                    <div
                      className="rvh-eyedropper-loupe"
                      style={{
                        left: `${loupeState.x}px`,
                        top: `${loupeState.y}px`,
                      }}
                      aria-hidden="true"
                    >
                      <span
                        className="rvh-eyedropper-loupe-ring"
                        style={{ backgroundColor: loupeState.hex }}
                      >
                        <IconPipette size={14} />
                      </span>
                      <span className="rvh-eyedropper-loupe-hex">
                        {loupeState.hex.toUpperCase()}
                      </span>
                    </div>
                  )}
                </article>
              )}

              {eyedropperActive && (
                <div className="rvh-eyedropper-hint">
                  <IconPipette size={12} />
                  <span>{t("grimoire.customizer.pickingFromCover")}</span>
                </div>
              )}

              {/* Cover Primary Action Row */}
              <div className="rvh-cover-actions">
                {customizerOpen && (
                  <div
                    className="rvh-segmented rvh-studio-preview-toggle"
                    role="tablist"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studioPreviewMode === "closed"}
                      className={
                        studioPreviewMode === "closed"
                          ? "rvh-seg-btn rvh-seg-btn--active"
                          : "rvh-seg-btn"
                      }
                      onClick={() => setStudioPreviewMode("closed")}
                    >
                      <IconBookClosed size={13} />
                      <span>{t("grimoire.customizer.previewClosed")}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studioPreviewMode === "open"}
                      className={
                        studioPreviewMode === "open"
                          ? "rvh-seg-btn rvh-seg-btn--active"
                          : "rvh-seg-btn"
                      }
                      onClick={() => {
                        setEyedropperActive(false);
                        setLoupeState(null);
                        setStudioPreviewMode("open");
                      }}
                    >
                      <IconBookOpen size={13} />
                      <span>{t("grimoire.customizer.previewOpen")}</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className="rvh-grimoire-open-btn"
                  onClick={() => discardStudioAndClose(true)}
                >
                  {isChronicle ? (
                    <IconFeather size={15} />
                  ) : (
                    <IconBookOpen size={15} />
                  )}
                  <span>
                    {isCharacterChronicle
                      ? t("chronicle.openCharacterBook")
                      : isCharacterBook
                      ? t("grimoire.openJournal")
                      : isChronicle
                      ? t("chronicle.openBook")
                      : t("grimoire.openBook")}
                  </span>
                </button>
                {!customizerOpen && (
                  <button
                    type="button"
                    className="rvh-grimoire-customize-btn"
                    onClick={openStudio}
                  >
                    <IconPalette size={14} />
                    <span>{t("grimoire.customizeCover")}</span>
                  </button>
                )}
              </div>
            </div>

            {customizerOpen && (
              <BookCoverCustomizer
                config={activeStudioConfig}
                ownerKind={ownerKind}
                ownerSlug={ownerSlug}
                sourcePath={ownerPath}
                saving={savingConfig}
                savedJustNow={savedJustNow}
                hasChanges={studioHasChanges}
                eyedropperActive={eyedropperActive}
                onToggleEyedropper={() => {
                  setStudioPreviewMode("closed");
                  setLoupeState(null);
                  setEyedropperActive((prev) => !prev);
                }}
                onChange={(next) => setDraftConfig(next)}
                onSave={() => void handleSaveStudio()}
                onClose={() => discardStudioAndClose(true)}
              />
            )}
          </div>
        ) : (
          /* ================= OPEN BOOK SPREAD ================= */
          <div
            className={[
              "rvh-grimoire-open-stage",
              coverPhase === "opening" ? "rvh-grimoire-open-stage--opening" : "",
              coverPhase === "closing" ? "rvh-grimoire-open-stage--closing" : "",
              coverPhase !== "idle" && !singlePageMode
                ? "rvh-grimoire-open-stage--cover-2p"
                : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {/* Compact Horizontal Ribbon Tabs in Single-Page Mobile/Tablet Mode */}
            {singlePageMode && (
              <nav className="rvh-grimoire-mobile-tabs">
                {book.tabs.map((tab) => {
                  const active = isTabActive(tab);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      className={
                        active
                          ? "rvh-grimoire-mobile-tab rvh-grimoire-mobile-tab--active"
                          : "rvh-grimoire-mobile-tab"
                      }
                      style={
                        { "--rvh-tab-color": tab.color } as React.CSSProperties
                      }
                      onClick={() => handleJumpToTab(tab)}
                    >
                      {getTabLabel(tab)}
                    </button>
                  );
                })}
              </nav>
            )}

            <div className="rvh-grimoire-book-assembly">
              {/* Physical Open Leather Board Binding (STRICTLY VIEWPORT-LOCKED!) */}
              <div
                className={[
                  "rvh-grimoire-board",
                  `rvh-board-corners--${localConfig.cornerStyle}`,
                  singlePageMode ? "rvh-grimoire-board--single" : "",
                  coverPhase !== "idle" && !singlePageMode
                    ? `rvh-grimoire-board--cover-${coverPhase}`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {/* Left Stacked Paper Edges */}
                {!singlePageMode && (
                  <div
                    className="rvh-grimoire-edge-stack rvh-grimoire-edge-stack--left"
                    aria-hidden="true"
                  />
                )}

                {/* Open Spread Paper Surface */}
                <div
                  className="rvh-grimoire-spread"
                  data-paper={localConfig.paperStyle}
                >
                  {/* Subtle Paper Grain Overlay */}
                  <div className="rvh-grimoire-paper-grain" aria-hidden="true" />

                  {/* Left (or Single) Page */}
                  <article className="rvh-grimoire-leaf rvh-grimoire-leaf--left">
                    {renderLeafContent(staticLeftPage, "left")}
                  </article>

                  {/* Center Gutter Shadow & Right Page (Desktop 2-Page Spread) */}
                  {!singlePageMode && (
                    <>
                      <div className="rvh-grimoire-gutter" aria-hidden="true" />
                      <article className="rvh-grimoire-leaf rvh-grimoire-leaf--right">
                        {renderLeafContent(staticRightPage, "right")}
                      </article>
                    </>
                  )}

                  {/* Dynamic Cast Shadow beneath Turning Page */}
                  {activeFlip && (
                    <div
                      key={`shadow-${activeFlip.nonce}`}
                      className={`rvh-grimoire-flip-shadow rvh-grimoire-flip-shadow--${activeFlip.direction}`}
                      aria-hidden="true"
                    />
                  )}

                  {/* Dynamic Cast Shadow beneath Opening/Closing Hardcover */}
                  {coverPhase !== "idle" && (
                    <div
                      className={`rvh-grimoire-cover-shadow rvh-grimoire-cover-shadow--${coverPhase}`}
                      aria-hidden="true"
                    />
                  )}

                  {/* Dedicated Calibrated 3D Stage (isolated from spread's overflow:hidden so preserve-3d & backface-visibility never flatten!) */}
                  {(activeFlip || coverPhase !== "idle") && (
                    <div className="rvh-grimoire-3d-stage" aria-hidden="true">
                      {/* Real Two-Sided 3D Flipbook Page Turn */}
                      {activeFlip && (
                        <div
                          key={`leaf-${activeFlip.nonce}`}
                          className={`rvh-grimoire-flip-leaf rvh-grimoire-flip-leaf--${activeFlip.direction}`}
                        >
                          {singlePageMode ? (
                            <>
                              <div className="rvh-flip-face rvh-flip-face--front rvh-grimoire-leaf rvh-grimoire-leaf--left">
                                {renderLeafContent(
                                  activeFlip.direction === "next"
                                    ? activeFlip.fromSpread.left
                                    : activeFlip.toSpread.left,
                                  "left"
                                )}
                                <div className="rvh-flip-sheen rvh-flip-sheen--front" />
                              </div>
                              <div className="rvh-flip-face rvh-flip-face--back rvh-flip-face--blank-back">
                                <div className="rvh-flip-sheen rvh-flip-sheen--back" />
                              </div>
                            </>
                          ) : activeFlip.direction === "next" ? (
                            <>
                              <div className="rvh-flip-face rvh-flip-face--front rvh-grimoire-leaf rvh-grimoire-leaf--right">
                                {renderLeafContent(
                                  activeFlip.fromSpread.right ?? null,
                                  "right"
                                )}
                                <div className="rvh-flip-sheen rvh-flip-sheen--front" />
                              </div>
                              <div className="rvh-flip-face rvh-flip-face--back rvh-grimoire-leaf rvh-grimoire-leaf--left">
                                {renderLeafContent(
                                  activeFlip.toSpread.left ?? null,
                                  "left"
                                )}
                                <div className="rvh-flip-sheen rvh-flip-sheen--back" />
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="rvh-flip-face rvh-flip-face--front rvh-grimoire-leaf rvh-grimoire-leaf--left">
                                {renderLeafContent(
                                  activeFlip.fromSpread.left ?? null,
                                  "left"
                                )}
                                <div className="rvh-flip-sheen rvh-flip-sheen--front" />
                              </div>
                              <div className="rvh-flip-face rvh-flip-face--back rvh-grimoire-leaf rvh-grimoire-leaf--right">
                                {renderLeafContent(
                                  activeFlip.toSpread.right ?? null,
                                  "right"
                                )}
                                <div className="rvh-flip-sheen rvh-flip-sheen--back" />
                              </div>
                            </>
                          )}
                        </div>
                      )}

                      {/* Physically Faithful 3D Hardcover Open / Close (opacity: 1 constant!) */}
                      {coverPhase !== "idle" && (
                        <div
                          className={`rvh-grimoire-cover-swing rvh-grimoire-cover-swing--${coverPhase}`}
                        >
                          {/* Outer Hardcover Front Face (visible 0deg -> -90deg) — 100% Unified Cover Art */}
                          <div className="rvh-cover-swing-face rvh-cover-swing-face--front">
                            <GrimoireCoverArt
                              variant="swing"
                              config={localConfig}
                              coverImageUrl={resolvedCoverImageUrl}
                              isChronicle={isChronicle}
                              eyebrow={coverEyebrow}
                              title={ownerTitle}
                              subtitle={coverSubtitle}
                              footer={coverFooter}
                              showPageEdges={false}
                            />
                          </div>

                          {/* Back Face (visible -90deg -> -180deg): Real Left Page on Desktop, Endpaper on Single-Page */}
                          {!singlePageMode ? (
                            <div className="rvh-cover-swing-face rvh-cover-swing-face--back rvh-cover-swing-face--paper rvh-grimoire-leaf rvh-grimoire-leaf--left">
                              {renderLeafContent(
                                currentSpread?.left ?? null,
                                "left"
                              )}
                              <div className="rvh-flip-sheen rvh-flip-sheen--back" />
                            </div>
                          ) : (
                            <div className="rvh-cover-swing-face rvh-cover-swing-face--back">
                              <div className="rvh-cover-endpaper-frame">
                                <span className="rvh-cover-endpaper-crest">
                                  {isChronicle && !isCharacterBook ? (
                                    <IconFeather size={26} />
                                  ) : (
                                    <GrimoireEmblemIcon
                                      emblem={localConfig.emblem}
                                      size={28}
                                    />
                                  )}
                                </span>
                                <span className="rvh-cover-endpaper-exlibris">
                                  {ownerTitle}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Clickable Side Hotspots with Subtle Page-Corner Curl */}
                  {spreadIndex > 0 && (
                    <button
                      type="button"
                      className="rvh-grimoire-edge-btn rvh-grimoire-edge-btn--prev"
                      onClick={handlePrevSpread}
                      title={t("grimoire.nav.prev")}
                    >
                      <IconChevronLeft size={20} />
                      <span
                        className="rvh-grimoire-corner-curl rvh-grimoire-corner-curl--prev"
                        aria-hidden="true"
                      />
                    </button>
                  )}
                  {spreadIndex < totalSpreads - 1 && (
                    <button
                      type="button"
                      className="rvh-grimoire-edge-btn rvh-grimoire-edge-btn--next"
                      onClick={handleNextSpread}
                      title={t("grimoire.nav.next")}
                    >
                      <IconChevronRight size={20} />
                      <span
                        className="rvh-grimoire-corner-curl rvh-grimoire-corner-curl--next"
                        aria-hidden="true"
                      />
                    </button>
                  )}
                </div>

                {/* Right Stacked Paper Edges */}
                <div
                  className="rvh-grimoire-edge-stack rvh-grimoire-edge-stack--right"
                  aria-hidden="true"
                />
              </div>

              {/* Sticky Tabs Attached to Outer Right Edge (Desktop) */}
              {!singlePageMode && (
                <nav className="rvh-grimoire-sticky-tabs">
                  {book.tabs.map((tab, tabIdx) => {
                    const active = isTabActive(tab);
                    const label = getTabLabel(tab);
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        className={
                          active
                            ? "rvh-grimoire-sticky-tab rvh-grimoire-sticky-tab--active"
                            : "rvh-grimoire-sticky-tab"
                        }
                        aria-current={active ? "page" : undefined}
                        style={
                          {
                            "--rvh-tab-color": tab.color,
                            "--rvh-tab-idx": String(tabIdx),
                          } as React.CSSProperties
                        }
                        onClick={() => handleJumpToTab(tab)}
                        title={label}
                      >
                        <span className="rvh-grimoire-sticky-label">
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </nav>
              )}
            </div>

            {/* Bottom Page Turn Bar */}
            <div className="rvh-grimoire-nav-bar">
              <button
                type="button"
                className="rvh-grimoire-nav-btn"
                onClick={handlePrevSpread}
                disabled={spreadIndex <= 0}
              >
                <IconChevronLeft size={15} />
                <span>
                  {spreadIndex === 1
                    ? t("grimoire.closeToCover")
                    : t("grimoire.nav.prev")}
                </span>
              </button>

              <div className="rvh-grimoire-nav-center">
                <button
                  type="button"
                  className="rvh-grimoire-nav-pill"
                  onClick={() => navigateToSpread(0, "prev")}
                  title={t("grimoire.closeToCover")}
                >
                  <IconBookClosed size={14} />
                </button>
                <span className="rvh-grimoire-nav-counter">{spreadLabel}</span>
                {!singlePageMode && (
                  <span className="rvh-grimoire-nav-hint">
                    {t("grimoire.nav.keyboardHint")}
                  </span>
                )}
              </div>

              <button
                type="button"
                className="rvh-grimoire-nav-btn"
                onClick={handleNextSpread}
                disabled={spreadIndex >= totalSpreads - 1}
              >
                <span>{t("grimoire.nav.next")}</span>
                <IconChevronRight size={15} />
              </button>
            </div>
          </div>
        )}
      </div>

      {lightbox && (
        <Lightbox
          images={lightbox.images}
          activeIndex={lightbox.index}
          title={lightbox.title}
          onChangeIndex={(nextIndex) =>
            setLightbox((prev) => (prev ? { ...prev, index: nextIndex } : null))
          }
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
};
