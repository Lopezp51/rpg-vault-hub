import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  getLanguage,
  ItemView,
  Notice,
  type App,
  type TFile,
  type ViewStateResult,
  type WorkspaceLeaf,
} from "obsidian";
import { stripWikilink } from "../data/schema";
import {
  resolveDefaultActiveCampaign,
  resolveDefaultSheetPc,
} from "../data/settings";
import { buildCampaignThemeVars } from "../data/themes";
import type {
  CampaignRecord,
  HubSettings,
  PcRecord,
  VaultIndex,
} from "../data/types";
import {
  resolveLanguage,
  t as translate,
  type TranslationKey,
} from "../i18n/index";
import {
  createTtrpgSheetForPc,
  isDnd5eSheetPluginAvailable,
  isTtrpgToolkitPluginAvailable,
  linkExistingSheetNoteToPc,
  linkExistingSidecarToPc,
  listAvailableSidecarFiles,
  listCandidateSheetNotes,
  openDnd5eSetupForPcNote,
  type AvailableSheetNoteEntry,
  type AvailableSidecarEntry,
} from "../services/characterSheetBridge";
import { resolveVaultImageSrc } from "../services/vaultScanner";
import { EmbeddedDnd5eSheet } from "./EmbeddedDnd5eSheet";
import {
  EmbeddedTtrpgSheet,
  type SheetHeroBannerData,
} from "./EmbeddedTtrpgSheet";
import type { HubPluginApi } from "./HubContext";
import type { HubViewHost } from "./HubView";
import {
  IconBackpack,
  IconBookMarked,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconEdit,
  IconExternalLink,
  IconLink,
  IconPin,
  IconPlus,
  IconRefresh,
  IconShield,
  IconSparkles,
} from "./icons";
import { NativeCharacterSheet } from "./NativeCharacterSheet";

export const CHARACTER_SHEETS_VIEW_TYPE = "rpg-vault-character-sheets-view";

function detectDarkMode(): boolean {
  return document.body.classList.contains("theme-dark");
}

function isVideoMediaUrl(src: string): boolean {
  return /\.(?:mp4|webm)(?:[?#]|$)/i.test(src);
}

function collectStringRefs(value: unknown): string[] {
  if (typeof value === "string") {
    const cleaned = stripWikilink(value.replace(/^!/, "")).trim();
    return cleaned ? [cleaned] : [];
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      if (typeof item === "string") {
        const cleaned = stripWikilink(item.replace(/^!/, "")).trim();
        if (cleaned) out.push(cleaned);
      }
    }
    return out;
  }
  return [];
}

interface CharacterSheetsAppProps {
  app: App;
  plugin: HubPluginApi;
  index: VaultIndex;
  settings: HubSettings;
  obsidianLocale: string;
  initialPcPath?: string;
  pendingPcSelection?: { pcPath: string; nonce: number };
  onSelectedPcPersist: (pcPath?: string) => void;
}

const CharacterSheetsApp: React.FC<CharacterSheetsAppProps> = ({
  app,
  plugin,
  index,
  settings,
  obsidianLocale,
  initialPcPath,
  pendingPcSelection,
  onSelectedPcPersist,
}) => {
  const [isDark, setIsDark] = useState<boolean>(detectDarkMode);
  const [selectedPcPath, setSelectedPcPath] = useState<string | undefined>(
    initialPcPath
  );
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);

  // TTRPG UI Toolkit Quick Builder & Note Linker state
  const [builderOpen, setBuilderOpen] = useState<boolean>(false);
  const [creatingSheet, setCreatingSheet] = useState<boolean>(false);
  const [builderRace, setBuilderRace] = useState<string>("");
  const [builderClass, setBuilderClass] = useState<string>("");
  const [builderSubclass, setBuilderSubclass] = useState<string>("");
  const [builderLevel, setBuilderLevel] = useState<string>("1");
  const [builderHp, setBuilderHp] = useState<string>("12");
  const [builderAc, setBuilderAc] = useState<string>("14");
  const [builderHitDie, setBuilderHitDie] = useState<string>("d10");

  const [linkNotePanelOpen, setLinkNotePanelOpen] = useState<boolean>(false);
  const [candidateNotes, setCandidateNotes] = useState<
    AvailableSheetNoteEntry[]
  >([]);
  const [loadingNotes, setLoadingNotes] = useState<boolean>(false);
  const [linkingNotePath, setLinkingNotePath] = useState<string | null>(null);

  // Legacy 5e sidecar linker state (shown only when automated-dnd-character-sheet is enabled)
  const [linkPanelOpen, setLinkPanelOpen] = useState<boolean>(false);
  const [availableSidecars, setAvailableSidecars] = useState<
    AvailableSidecarEntry[]
  >([]);
  const [loadingSidecars, setLoadingSidecars] = useState<boolean>(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [embedNonce, setEmbedNonce] = useState<number>(0);
  const [stateSyncNonce, setStateSyncNonce] = useState<number>(0);
  const viewInstanceIdRef = useRef<string>(
    `sheets-${Math.random().toString(36).slice(2, 10)}`
  );
  const [lightboxState, setLightboxState] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  const pickerRef = useRef<HTMLDivElement | null>(null);
  const lastSelectionNonceRef = useRef<number>(0);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(detectDarkMode());
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        pickerRef.current &&
        e.target instanceof Node &&
        !pickerRef.current.contains(e.target)
      ) {
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [pickerOpen]);

  // Keyboard navigation for standalone portrait lightbox
  useEffect(() => {
    if (!lightboxState) return;
    const onKeyDown = (evt: KeyboardEvent): void => {
      if (evt.key === "Escape") {
        evt.preventDefault();
        setLightboxState(null);
      } else if (evt.key === "ArrowLeft" && lightboxState.images.length > 1) {
        evt.preventDefault();
        setLightboxState((prev) =>
          prev
            ? {
                ...prev,
                index:
                  (prev.index - 1 + prev.images.length) % prev.images.length,
              }
            : null
        );
      } else if (evt.key === "ArrowRight" && lightboxState.images.length > 1) {
        evt.preventDefault();
        setLightboxState((prev) =>
          prev
            ? { ...prev, index: (prev.index + 1) % prev.images.length }
            : null
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxState]);

  const lang = useMemo(
    () => resolveLanguage(settings.language, obsidianLocale),
    [settings.language, obsidianLocale]
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(lang, key, params),
    [lang]
  );

  const toolkitAvailable = isTtrpgToolkitPluginAvailable(app);
  const dnd5ePluginAvailable = isDnd5eSheetPluginAvailable(app);

  const activeCampaign = useMemo(
    () =>
      resolveDefaultActiveCampaign(
        index.campaigns,
        settings.lastActiveCampaignSlug
      ),
    [index.campaigns, settings.lastActiveCampaignSlug]
  );

  // Exclusive scope: ONLY `is_mine: true` PCs (other party PCs are narrative dossiers)
  const myPcs = useMemo(() => {
    const activeSlug = activeCampaign?.slug;
    const pinnedPath = settings.pinnedSheetPcPath;
    return index.pcs
      .filter((p) => p.isMine)
      .sort((a, b) => {
        const aPin = pinnedPath && a.path === pinnedPath ? 1 : 0;
        const bPin = pinnedPath && b.path === pinnedPath ? 1 : 0;
        if (aPin !== bPin) return bPin - aPin;
        const aAct = activeSlug && a.campaignSlug === activeSlug ? 1 : 0;
        const bAct = activeSlug && b.campaignSlug === activeSlug ? 1 : 0;
        if (aAct !== bAct) return bAct - aAct;
        return a.title.localeCompare(b.title);
      });
  }, [index.pcs, activeCampaign?.slug, settings.pinnedSheetPcPath]);

  const defaultPc = useMemo(
    () => resolveDefaultSheetPc(index, settings),
    [index, settings]
  );

  // Apply external selection (e.g. clicking "Ficha" from a PC's Diary)
  useEffect(() => {
    if (
      pendingPcSelection &&
      pendingPcSelection.nonce !== lastSelectionNonceRef.current
    ) {
      lastSelectionNonceRef.current = pendingPcSelection.nonce;
      setSelectedPcPath(pendingPcSelection.pcPath);
      setBuilderOpen(false);
      setLinkNotePanelOpen(false);
      setLinkPanelOpen(false);
    }
  }, [pendingPcSelection]);

  const selectedPc: PcRecord | undefined = useMemo(() => {
    if (selectedPcPath) {
      const exact = myPcs.find((p) => p.path === selectedPcPath);
      if (exact) return exact;
    }
    return defaultPc ?? myPcs[0];
  }, [myPcs, selectedPcPath, defaultPc]);

  useEffect(() => {
    onSelectedPcPersist(selectedPc?.path);
  }, [selectedPc?.path, onSelectedPcPersist]);

  // Pre-fill quick sheet builder defaults whenever the selected PC changes
  useEffect(() => {
    if (!selectedPc) return;
    setBuilderRace(selectedPc.combat?.race ?? selectedPc.sheetSummary?.race ?? "");
    setBuilderClass(selectedPc.className ?? selectedPc.sheetSummary?.classSummary ?? "");
    setBuilderSubclass(selectedPc.combat?.subclass ?? "");
    setBuilderLevel(String(selectedPc.level ?? selectedPc.sheetSummary?.level ?? 1));
    setBuilderHp(String(selectedPc.combat?.maxHp ?? selectedPc.sheetSummary?.hpMax ?? 12));
    setBuilderAc(String(selectedPc.combat?.ac ?? selectedPc.sheetSummary?.ac ?? 14));
    setBuilderHitDie(selectedPc.combat?.hitDieType ?? "d10");
  }, [selectedPc?.path]);

  const selectedCampaign: CampaignRecord | undefined = useMemo(() => {
    if (!selectedPc?.campaignSlug) return undefined;
    return index.campaigns.find((c) => c.slug === selectedPc.campaignSlug);
  }, [index.campaigns, selectedPc?.campaignSlug]);

  const sheetAccentHex = useMemo((): string | undefined => {
    if (selectedPc?.sheetNotePath) {
      const sheetFile = app.vault.getAbstractFileByPath(
        selectedPc.sheetNotePath
      );
      if (sheetFile && "extension" in sheetFile) {
        const cache = app.metadataCache.getFileCache(sheetFile as TFile);
        const fm = cache?.frontmatter as Record<string, unknown> | undefined;
        const raw = fm?.accent ?? fm?.cor;
        if (typeof raw === "string" && raw.trim().length > 0) {
          return raw.trim();
        }
      }
    }
    return selectedCampaign?.accent;
  }, [app, selectedPc?.sheetNotePath, selectedCampaign?.accent, embedNonce]);

  const themeVars = useMemo(
    () =>
      buildCampaignThemeVars(
        sheetAccentHex,
        settings.dynamicCampaignTheme,
        isDark
      ),
    [sheetAccentHex, settings.dynamicCampaignTheme, isDark]
  );

  const isPinned = Boolean(
    selectedPc && settings.pinnedSheetPcPath === selectedPc.path
  );

  const allLinkedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const pc of index.pcs) {
      if (pc.characterId) {
        ids.add(pc.characterId.toLowerCase());
      }
    }
    return ids;
  }, [index.pcs]);

  const allLinkedSheetPaths = useMemo(() => {
    const paths = new Set<string>();
    for (const pc of index.pcs) {
      if (pc.sheetNotePath) {
        paths.add(pc.sheetNotePath.toLowerCase());
      }
    }
    return paths;
  }, [index.pcs]);

  const resolvePortrait = useCallback(
    (pc: PcRecord): string | undefined => {
      const bookCover = pc.grimoire?.coverImage?.trim().toLowerCase();
      const refs = [pc.cover, ...pc.gallery].filter((r): r is string =>
        Boolean(r && r.trim().toLowerCase() !== bookCover)
      );
      if (refs.length === 0) return undefined;
      return resolveVaultImageSrc(app, refs[0], pc.path);
    },
    [app]
  );

  // Collect all character portraits (from Ficha.md frontmatter first, then PC cover/gallery),
  // strictly excluding grimoire.coverImage so leather book covers never replace character portraits.
  const selectedPcPortraits = useMemo((): string[] => {
    if (!selectedPc) return [];
    const bookCoverRef = selectedPc.grimoire?.coverImage?.trim().toLowerCase();
    const urls: string[] = [];
    const seen = new Set<string>();

    const pushRef = (ref: string, sourcePath: string) => {
      const trimmed = ref.trim();
      if (!trimmed) return;
      if (bookCoverRef && trimmed.toLowerCase() === bookCoverRef) return;
      const src = resolveVaultImageSrc(app, trimmed, sourcePath);
      if (src && !seen.has(src)) {
        seen.add(src);
        urls.push(src);
      }
    };

    if (selectedPc.sheetNotePath) {
      const sheetFile = app.vault.getAbstractFileByPath(
        selectedPc.sheetNotePath
      );
      if (sheetFile && "extension" in sheetFile) {
        const cache = app.metadataCache.getFileCache(sheetFile as TFile);
        const fm = cache?.frontmatter as Record<string, unknown> | undefined;
        if (fm) {
          for (const key of [
            "banner",
            "portrait",
            "retrato",
            "image",
            "imagem",
            "cover",
            "portraits",
            "retratos",
            "gallery",
            "galeria",
          ]) {
            for (const ref of collectStringRefs(fm[key])) {
              pushRef(ref, selectedPc.sheetNotePath);
            }
          }
        }
      }
    }

    if (selectedPc.cover) {
      pushRef(selectedPc.cover, selectedPc.path);
    }
    for (const ref of selectedPc.gallery) {
      pushRef(ref, selectedPc.path);
    }

    return urls;
  }, [app, selectedPc, embedNonce]);

  const handleTogglePortraitStyle = useCallback(() => {
    const next =
      settings.sheetPortraitStyle === "compact" ? "banner" : "compact";
    void plugin.saveSettings({ sheetPortraitStyle: next });
  }, [settings.sheetPortraitStyle, plugin]);

  const heroBannerData = useMemo((): SheetHeroBannerData | undefined => {
    if (!selectedPc || selectedPcPortraits.length === 0) return undefined;
    const subtitleParts = [
      selectedPc.combat?.race ?? selectedPc.sheetSummary?.race,
      selectedPc.className ?? selectedPc.sheetSummary?.classSummary,
      selectedPc.combat?.subclass,
      selectedPc.level !== undefined
        ? `${t("sheets.native.levelShort")} ${selectedPc.level}`
        : undefined,
    ].filter(Boolean);

    const style = settings.sheetPortraitStyle;
    return {
      images: selectedPcPortraits,
      title: selectedPc.title,
      subtitle: subtitleParts.join(" · ") || undefined,
      campaignTitle: selectedCampaign?.title,
      style,
      toggleStyleLabel:
        style === "compact"
          ? t("sheets.portrait.toggleToBanner")
          : t("sheets.portrait.toggleToCompact"),
      onToggleStyle: handleTogglePortraitStyle,
      onOpenLightbox: (idx: number) =>
        setLightboxState({
          images: selectedPcPortraits,
          index: idx,
          title: selectedPc.title,
        }),
    };
  }, [
    selectedPc,
    selectedPcPortraits,
    selectedCampaign?.title,
    settings.sheetPortraitStyle,
    handleTogglePortraitStyle,
    t,
  ]);

  const handleTogglePin = useCallback(async () => {
    if (!selectedPc) return;
    if (isPinned) {
      await plugin.saveSettings({ pinnedSheetPcPath: undefined });
      new Notice(t("sheets.unpinnedNotice"));
    } else {
      await plugin.saveSettings({
        pinnedSheetPcPath: selectedPc.path,
        ...(selectedPc.campaignSlug
          ? { lastActiveCampaignSlug: selectedPc.campaignSlug }
          : {}),
      });
      new Notice(t("sheets.pinnedNotice", { name: selectedPc.title }));
    }
  }, [selectedPc, isPinned, plugin, t]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await plugin.refreshIndex();
      setEmbedNonce((n) => n + 1);
    } finally {
      setRefreshing(false);
    }
  }, [plugin]);

  const handleOpenNote = useCallback(async () => {
    if (!selectedPc) return;
    const file = app.vault.getAbstractFileByPath(selectedPc.path);
    if (file && "extension" in file) {
      await app.workspace.getLeaf("tab").openFile(file as never);
    }
  }, [app, selectedPc]);

  const handleOpenSheetNote = useCallback(async () => {
    if (!selectedPc?.sheetNotePath) return;
    const file = app.vault.getAbstractFileByPath(selectedPc.sheetNotePath);
    if (file && "extension" in file) {
      await app.workspace.getLeaf("tab").openFile(file as never);
    }
  }, [app, selectedPc]);

  const handleCreateTtrpgSheet = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!selectedPc || creatingSheet) return;
      setCreatingSheet(true);
      try {
        const parsedLevel = Math.max(1, Number.parseInt(builderLevel, 10) || 1);
        const parsedHp = Math.max(1, Number.parseInt(builderHp, 10) || 12);
        const parsedAc = Math.max(1, Number.parseInt(builderAc, 10) || 14);
        await createTtrpgSheetForPc(app, selectedPc, lang, {
          race: builderRace.trim() || undefined,
          className: builderClass.trim() || undefined,
          subclass: builderSubclass.trim() || undefined,
          level: parsedLevel,
          hp: parsedHp,
          ac: parsedAc,
          hitDie: builderHitDie,
        });
        await plugin.refreshIndex();
        setBuilderOpen(false);
        setLinkNotePanelOpen(false);
        setEmbedNonce((n) => n + 1);
        new Notice(
          t("sheets.ttrpg.createdNotice", { name: selectedPc.title })
        );
      } catch {
        new Notice(t("sheets.ttrpg.createError"));
      } finally {
        setCreatingSheet(false);
      }
    },
    [
      selectedPc,
      creatingSheet,
      builderRace,
      builderClass,
      builderSubclass,
      builderLevel,
      builderHp,
      builderAc,
      builderHitDie,
      app,
      lang,
      plugin,
      t,
    ]
  );

  const handleToggleLinkNotePanel = useCallback(async () => {
    if (!selectedPc) return;
    if (linkNotePanelOpen) {
      setLinkNotePanelOpen(false);
      return;
    }
    setBuilderOpen(false);
    setLinkPanelOpen(false);
    setLinkNotePanelOpen(true);
    setLoadingNotes(true);
    try {
      const notes = await listCandidateSheetNotes(
        app,
        selectedPc,
        allLinkedSheetPaths
      );
      setCandidateNotes(notes);
    } finally {
      setLoadingNotes(false);
    }
  }, [selectedPc, linkNotePanelOpen, app, allLinkedSheetPaths]);

  const handleLinkSheetNote = useCallback(
    async (entry: AvailableSheetNoteEntry) => {
      if (!selectedPc) return;
      setLinkingNotePath(entry.path);
      try {
        await linkExistingSheetNoteToPc(app, selectedPc, entry.path);
        await plugin.refreshIndex();
        setLinkNotePanelOpen(false);
        setEmbedNonce((n) => n + 1);
        new Notice(
          t("sheets.ttrpg.linkedNotice", { name: selectedPc.title })
        );
      } catch {
        new Notice(t("sheets.setup.linkError"));
      } finally {
        setLinkingNotePath(null);
      }
    },
    [app, selectedPc, plugin, t]
  );

  const handleCreateSheet5e = useCallback(() => {
    if (!selectedPc) return;
    const opened = openDnd5eSetupForPcNote(
      app,
      selectedPc.path,
      selectedPc.title,
      () => {
        setLinkPanelOpen(false);
        void plugin.refreshIndex().then(() => {
          setEmbedNonce((n) => n + 1);
        });
      }
    );
    if (!opened) {
      new Notice(t("sheets.pluginMissingNotice"));
    }
  }, [app, selectedPc, plugin, t]);

  const handleToggleLinkPanel = useCallback(async () => {
    if (linkPanelOpen) {
      setLinkPanelOpen(false);
      return;
    }
    setBuilderOpen(false);
    setLinkNotePanelOpen(false);
    setLinkPanelOpen(true);
    setLoadingSidecars(true);
    try {
      const files = await listAvailableSidecarFiles(
        app,
        settings,
        allLinkedIds
      );
      setAvailableSidecars(files);
    } finally {
      setLoadingSidecars(false);
    }
  }, [linkPanelOpen, app, settings, allLinkedIds]);

  const handleLinkSidecar = useCallback(
    async (entry: AvailableSidecarEntry) => {
      if (!selectedPc || entry.alreadyLinked) return;
      setLinkingId(entry.characterId);
      try {
        await linkExistingSidecarToPc(app, selectedPc.path, entry);
        await plugin.refreshIndex();
        setLinkPanelOpen(false);
        setEmbedNonce((n) => n + 1);
        new Notice(
          t("sheets.setup.linkedNotice", {
            name: selectedPc.title,
          })
        );
      } catch {
        new Notice(t("sheets.setup.linkError"));
      } finally {
        setLinkingId(null);
      }
    },
    [app, selectedPc, plugin, t]
  );

  const hasTtrpgSheet = Boolean(selectedPc?.sheetNotePath);
  const hasDnd5eSheet = Boolean(
    !hasTtrpgSheet && dnd5ePluginAvailable && selectedPc?.characterId
  );
  const hasLegacyMobileOnly5e = Boolean(
    !hasTtrpgSheet && !dnd5ePluginAvailable && selectedPc?.characterId
  );

  // Live cross-view sync: refresh when another view updates this character's TTRPG state
  // or when the user switches back onto this sheet tab after editing elsewhere.
  useEffect(() => {
    const activeSheetPath = selectedPc?.sheetNotePath;
    if (!activeSheetPath) return;

    const unsub = plugin.subscribeTtrpgState((changedPath, sourceId) => {
      if (
        changedPath === activeSheetPath &&
        sourceId !== viewInstanceIdRef.current
      ) {
        setStateSyncNonce((n) => n + 1);
      }
    });

    const leafRef = app.workspace.on("active-leaf-change", (leaf) => {
      if (leaf?.view?.getViewType() === CHARACTER_SHEETS_VIEW_TYPE) {
        setStateSyncNonce((n) => n + 1);
      }
    });

    return () => {
      unsub();
      app.workspace.offref(leafRef);
    };
  }, [app, plugin, selectedPc?.sheetNotePath]);

  const handleTtrpgInteraction = useCallback(() => {
    const activeSheetPath = selectedPc?.sheetNotePath;
    if (!activeSheetPath) return;
    plugin.notifyTtrpgStateChanged(activeSheetPath, viewInstanceIdRef.current);
  }, [plugin, selectedPc?.sheetNotePath]);

  const rootClasses = [
    "rvh-root",
    "rvh-sheets-root",
    settings.themePreset === "parchment"
      ? "rvh-theme-parchment"
      : "rvh-theme-native",
    isDark ? "rvh-dark" : "rvh-light",
  ].join(" ");

  return (
    <div className={rootClasses} style={themeVars as React.CSSProperties}>
      {/* Clean Single-Row Top Bar */}
      <header className="rvh-sheets-topbar">
        <div className="rvh-sheets-topbar-left">
          {/* Quick Character Switcher (is_mine: true only) */}
          <div className="rvh-sheets-picker" ref={pickerRef}>
            <button
              type="button"
              className="rvh-sheets-picker-trigger"
              onClick={() => setPickerOpen((prev) => !prev)}
              disabled={myPcs.length === 0}
              title={t("sheets.selector.label")}
            >
              {selectedPc ? (
                <>
                  <span className="rvh-sheets-picker-avatar">
                    {resolvePortrait(selectedPc) ? (
                      <img
                        src={resolvePortrait(selectedPc)}
                        alt={selectedPc.title}
                      />
                    ) : (
                      <IconShield size={14} />
                    )}
                  </span>
                  <span className="rvh-sheets-picker-text">
                    <strong>{selectedPc.title}</strong>
                    <span className="rvh-sheets-picker-meta">
                      {[
                        selectedPc.className,
                        selectedPc.level !== undefined
                          ? `${t("sheets.native.levelShort")} ${selectedPc.level}`
                          : undefined,
                        selectedCampaign?.title,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </>
              ) : (
                <span className="rvh-sheets-picker-text">
                  <strong>{t("sheets.title")}</strong>
                </span>
              )}
              <IconChevronDown size={14} />
            </button>

            {pickerOpen && myPcs.length > 0 && (
              <div className="rvh-sheets-picker-menu" role="listbox">
                <div className="rvh-sheets-picker-heading">
                  {t("sheets.selector.heading")}
                </div>
                {myPcs.map((pc) => {
                  const isCurrent = selectedPc?.path === pc.path;
                  const camp = index.campaigns.find(
                    (c) => c.slug === pc.campaignSlug
                  );
                  const portrait = resolvePortrait(pc);
                  const pcPinned = settings.pinnedSheetPcPath === pc.path;
                  const pcLinked = Boolean(pc.sheetNotePath || pc.characterId);
                  return (
                    <button
                      key={pc.path}
                      type="button"
                      role="option"
                      aria-selected={isCurrent}
                      className={
                        isCurrent
                          ? "rvh-sheets-picker-item rvh-sheets-picker-item--active"
                          : "rvh-sheets-picker-item"
                      }
                      onClick={() => {
                        setSelectedPcPath(pc.path);
                        setBuilderOpen(false);
                        setLinkNotePanelOpen(false);
                        setLinkPanelOpen(false);
                        setPickerOpen(false);
                        if (
                          pc.campaignSlug &&
                          pc.campaignSlug !== settings.lastActiveCampaignSlug
                        ) {
                          void plugin.saveSettings({
                            lastActiveCampaignSlug: pc.campaignSlug,
                          });
                        }
                      }}
                    >
                      <span className="rvh-sheets-picker-avatar">
                        {portrait ? (
                          <img src={portrait} alt={pc.title} />
                        ) : (
                          <IconShield size={13} />
                        )}
                      </span>
                      <span className="rvh-sheets-picker-item-info">
                        <span className="rvh-sheets-picker-item-title">
                          <strong>{pc.title}</strong>
                          {pcPinned && (
                            <span
                              className="rvh-sheets-picker-pin-badge"
                              title={t("sheets.pinnedBadge")}
                            >
                              <IconPin size={11} />
                            </span>
                          )}
                        </span>
                        <span className="rvh-sheets-picker-item-sub">
                          {[
                            pc.className,
                            pc.level !== undefined
                              ? `${t("sheets.native.levelShort")} ${pc.level}`
                              : undefined,
                            camp?.title,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <span
                        className={
                          pcLinked
                            ? "rvh-sheets-status-dot rvh-sheets-status-dot--linked"
                            : "rvh-sheets-status-dot"
                        }
                        title={
                          pcLinked
                            ? t("sheets.status.linked")
                            : t("sheets.status.unlinked")
                        }
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pin Default Sheet Button */}
          {selectedPc && (
            <button
              type="button"
              className={
                isPinned
                  ? "rvh-btn rvh-btn--primary rvh-btn--sm"
                  : "rvh-btn rvh-btn--ghost rvh-btn--sm"
              }
              onClick={() => void handleTogglePin()}
              title={isPinned ? t("sheets.unpin") : t("sheets.pin")}
              aria-label={isPinned ? t("sheets.unpin") : t("sheets.pin")}
            >
              <IconPin size={13} />
            </button>
          )}
        </div>

        {/* Right Actions: Edit Sheet, Diary, Open Note, Refresh */}
        <div className="rvh-sheets-topbar-right">
          {selectedPc?.sheetNotePath && (
            <button
              type="button"
              className="rvh-btn rvh-btn--secondary rvh-btn--sm"
              onClick={() => void handleOpenSheetNote()}
              title={t("sheets.action.editSheetTitle")}
            >
              <IconEdit size={13} />
              <span className="rvh-sheets-btn-label">
                {t("sheets.action.editSheet")}
              </span>
            </button>
          )}

          {selectedPc && (
            <>
              <button
                type="button"
                className="rvh-btn rvh-btn--secondary rvh-btn--sm"
                onClick={() => plugin.openBackpackModal(selectedPc.path)}
                title={t("sheets.action.openBackpackTitle")}
              >
                <IconBackpack size={13} />
                <span className="rvh-sheets-btn-label">
                  {t("sheets.action.openBackpack")}
                </span>
              </button>

              <button
                type="button"
                className="rvh-btn rvh-btn--secondary rvh-btn--sm"
                onClick={() =>
                  void plugin.activateNotebooksView({
                    pcPath: selectedPc.path,
                    campaignSlug: selectedPc.campaignSlug || undefined,
                  })
                }
                title={t("sheets.action.openDiaryTitle")}
              >
                <IconBookMarked size={13} />
                <span className="rvh-sheets-btn-label">
                  {t("sheets.action.openDiary")}
                </span>
              </button>

              <button
                type="button"
                className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                onClick={() => void handleOpenNote()}
                title={t("action.openNote")}
                aria-label={t("action.openNote")}
              >
                <IconExternalLink size={13} />
              </button>
            </>
          )}

          <button
            type="button"
            className="rvh-btn rvh-btn--ghost rvh-btn--sm"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            title={t("nav.refresh")}
            aria-label={t("nav.refresh")}
          >
            <IconRefresh size={13} />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="rvh-sheets-body">
        {!selectedPc ? (
          /* Empty State: No is_mine PCs in Vault */
          <div className="rvh-sheets-empty">
            <IconShield size={36} />
            <h2>{t("sheets.empty.title")}</h2>
            <p>{t("sheets.empty.desc")}</p>
            <button
              type="button"
              className="rvh-btn rvh-btn--primary"
              onClick={() =>
                plugin.openCreateEntityModal("pc", activeCampaign?.slug)
              }
            >
              <IconPlus size={15} />
              <span>{t("sheets.empty.createPc")}</span>
            </button>
          </div>
        ) : hasTtrpgSheet && selectedPc.sheetNotePath ? (
          /* Primary Experience: Interactive TTRPG UI Toolkit Markdown Sheet + Hero Portrait Banner */
          <EmbeddedTtrpgSheet
            app={app}
            sheetPath={selectedPc.sheetNotePath}
            toolkitAvailable={toolkitAvailable}
            hero={heroBannerData}
            refreshNonce={embedNonce}
            stateSyncNonce={stateSyncNonce}
            onTtrpgInteraction={handleTtrpgInteraction}
            loadingLabel={t("sheets.ttrpg.loading")}
            errorLabel={t("sheets.ttrpg.error")}
            pluginMissingBanner={t("sheets.ttrpg.pluginMissingBanner")}
            openNoteLabel={t("sheets.action.editSheet")}
            onOpenSheetNote={() => void handleOpenSheetNote()}
          />
        ) : hasDnd5eSheet && selectedPc.characterId ? (
          /* Legacy Support: Embedded automated-dnd-character-sheet (Desktop only) */
          <EmbeddedDnd5eSheet
            app={app}
            pcPath={selectedPc.path}
            characterId={selectedPc.characterId}
            refreshNonce={embedNonce}
            loadingLabel={t("sheets.embedded.loading")}
            errorLabel={t("sheets.embedded.error")}
          />
        ) : hasLegacyMobileOnly5e ? (
          /* Legacy Mobile Fallback: only when a PC still uses automated-dnd-character-sheet JSON */
          <NativeCharacterSheet
            app={app}
            pc={selectedPc}
            campaignTitle={selectedCampaign?.title}
            portraitSrc={resolvePortrait(selectedPc)}
            pluginAvailableOnDesktop={false}
            t={t}
          />
        ) : (
          /* Clean Setup State: Create or Link TTRPG UI Toolkit Sheet */
          <div className="rvh-sheets-unlinked-wrap">
            <section className="rvh-sheets-setup-card">
              <div className="rvh-sheets-setup-info">
                <div className="rvh-sheets-setup-badge">
                  <IconSparkles size={13} />
                  <span>{t("sheets.ttrpg.badge")}</span>
                </div>
                <h2>
                  {t("sheets.ttrpg.title", { name: selectedPc.title })}
                </h2>
                <p>{t("sheets.ttrpg.desc")}</p>
              </div>
              <div className="rvh-sheets-setup-actions">
                <button
                  type="button"
                  className="rvh-btn rvh-btn--primary"
                  onClick={() => {
                    setBuilderOpen((prev) => !prev);
                    setLinkNotePanelOpen(false);
                    setLinkPanelOpen(false);
                  }}
                >
                  <IconPlus size={14} />
                  <span>{t("sheets.ttrpg.createCta")}</span>
                </button>
                <button
                  type="button"
                  className="rvh-btn rvh-btn--secondary"
                  onClick={() => void handleToggleLinkNotePanel()}
                >
                  <IconLink size={14} />
                  <span>{t("sheets.ttrpg.linkNoteCta")}</span>
                </button>
                {dnd5ePluginAvailable && (
                  <>
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--ghost"
                      onClick={handleCreateSheet5e}
                    >
                      <span>{t("sheets.setup.createCta")}</span>
                    </button>
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--ghost"
                      onClick={() => void handleToggleLinkPanel()}
                    >
                      <span>{t("sheets.setup.linkExistingCta")}</span>
                    </button>
                  </>
                )}
              </div>

              {/* Inline TTRPG UI Toolkit Quick Sheet Builder */}
              {builderOpen && (
                <form
                  className="rvh-sheets-builder-form"
                  onSubmit={(e) => void handleCreateTtrpgSheet(e)}
                >
                  <div className="rvh-sheets-builder-grid">
                    <label className="rvh-sheets-builder-field">
                      <span>{t("sheets.ttrpg.fieldRace")}</span>
                      <input
                        type="text"
                        className="rvh-input"
                        value={builderRace}
                        onChange={(e) => setBuilderRace(e.target.value)}
                        placeholder={t("sheets.ttrpg.placeholderRace")}
                      />
                    </label>
                    <label className="rvh-sheets-builder-field">
                      <span>{t("sheets.ttrpg.fieldClass")}</span>
                      <input
                        type="text"
                        className="rvh-input"
                        value={builderClass}
                        onChange={(e) => setBuilderClass(e.target.value)}
                        placeholder={t("sheets.ttrpg.placeholderClass")}
                      />
                    </label>
                    <label className="rvh-sheets-builder-field">
                      <span>{t("sheets.ttrpg.fieldSubclass")}</span>
                      <input
                        type="text"
                        className="rvh-input"
                        value={builderSubclass}
                        onChange={(e) => setBuilderSubclass(e.target.value)}
                        placeholder={t("sheets.ttrpg.placeholderSubclass")}
                      />
                    </label>
                    <label className="rvh-sheets-builder-field rvh-sheets-builder-field--sm">
                      <span>{t("sheets.ttrpg.fieldLevel")}</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        className="rvh-input"
                        value={builderLevel}
                        onChange={(e) => setBuilderLevel(e.target.value)}
                      />
                    </label>
                    <label className="rvh-sheets-builder-field rvh-sheets-builder-field--sm">
                      <span>{t("sheets.ttrpg.fieldHp")}</span>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        className="rvh-input"
                        value={builderHp}
                        onChange={(e) => setBuilderHp(e.target.value)}
                      />
                    </label>
                    <label className="rvh-sheets-builder-field rvh-sheets-builder-field--sm">
                      <span>{t("sheets.native.ac")}</span>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        className="rvh-input"
                        value={builderAc}
                        onChange={(e) => setBuilderAc(e.target.value)}
                      />
                    </label>
                    <label className="rvh-sheets-builder-field rvh-sheets-builder-field--sm">
                      <span>{t("charPane.hitDice")}</span>
                      <select
                        className="rvh-input"
                        value={builderHitDie}
                        onChange={(e) => setBuilderHitDie(e.target.value)}
                      >
                        <option value="d6">d6</option>
                        <option value="d8">d8</option>
                        <option value="d10">d10</option>
                        <option value="d12">d12</option>
                      </select>
                    </label>
                  </div>
                  <div className="rvh-sheets-builder-footer">
                    <span className="rvh-native-empty-hint">
                      {t("sheets.ttrpg.builderHint")}
                    </span>
                    <button
                      type="submit"
                      className="rvh-btn rvh-btn--primary rvh-btn--sm"
                      disabled={creatingSheet}
                    >
                      <IconSparkles size={13} />
                      <span>{t("sheets.ttrpg.generateBtn")}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Existing Markdown Sheet Note Linker */}
              {linkNotePanelOpen && (
                <div className="rvh-sheets-link-panel">
                  <div className="rvh-sheets-link-panel-head">
                    <strong>{t("sheets.ttrpg.availableNotesTitle")}</strong>
                  </div>
                  {loadingNotes ? (
                    <p className="rvh-native-empty-hint">
                      {t("sheets.setup.loadingJson")}
                    </p>
                  ) : candidateNotes.length === 0 ? (
                    <p className="rvh-native-empty-hint">
                      {t("sheets.ttrpg.noNotesFound")}
                    </p>
                  ) : (
                    <div className="rvh-sheets-link-list">
                      {candidateNotes.map((entry) => (
                        <div key={entry.path} className="rvh-sheets-link-row">
                          <div className="rvh-sheets-link-meta">
                            <strong>{entry.fileName}</strong>
                            <span>{entry.path}</span>
                          </div>
                          {entry.alreadyLinked ? (
                            <span className="rvh-chip">
                              <IconCheck size={11} />{" "}
                              {t("sheets.setup.alreadyLinked")}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="rvh-btn rvh-btn--primary rvh-btn--sm"
                              disabled={linkingNotePath === entry.path}
                              onClick={() => void handleLinkSheetNote(entry)}
                            >
                              {t("sheets.setup.linkBtn")}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Legacy 5e Sidecar Linker (only when automated-dnd-character-sheet is enabled) */}
              {linkPanelOpen && (
                <div className="rvh-sheets-link-panel">
                  <div className="rvh-sheets-link-panel-head">
                    <strong>{t("sheets.setup.availableJsonTitle")}</strong>
                    <span className="rvh-sheets-link-folder">
                      {settings.sheetDataFolder}
                    </span>
                  </div>
                  {loadingSidecars ? (
                    <p className="rvh-native-empty-hint">
                      {t("sheets.setup.loadingJson")}
                    </p>
                  ) : availableSidecars.length === 0 ? (
                    <p className="rvh-native-empty-hint">
                      {t("sheets.setup.noJsonFound")}
                    </p>
                  ) : (
                    <div className="rvh-sheets-link-list">
                      {availableSidecars.map((entry) => (
                        <div
                          key={entry.characterId}
                          className="rvh-sheets-link-row"
                        >
                          <div className="rvh-sheets-link-meta">
                            <strong>{entry.name || entry.characterId}</strong>
                            <span>
                              {[
                                entry.classSummary,
                                entry.level !== undefined
                                  ? `${t("sheets.native.levelShort")} ${entry.level}`
                                  : undefined,
                                entry.edition ? `5e ${entry.edition}` : undefined,
                              ]
                                .filter(Boolean)
                                .join(" · ") || entry.characterId}
                            </span>
                          </div>
                          {entry.alreadyLinked ? (
                            <span className="rvh-chip">
                              <IconCheck size={11} />{" "}
                              {t("sheets.setup.alreadyLinked")}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="rvh-btn rvh-btn--primary rvh-btn--sm"
                              disabled={linkingId === entry.characterId}
                              onClick={() => void handleLinkSidecar(entry)}
                            >
                              {t("sheets.setup.linkBtn")}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Standalone Portrait Lightbox */}
      {lightboxState && lightboxState.images.length > 0 && (
        <div
          className="rvh-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxState(null)}
        >
          <div
            className="rvh-lightbox-stage"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rvh-lightbox-header">
              <div className="rvh-lightbox-title">
                <span>{lightboxState.title}</span>
                {lightboxState.images.length > 1 && (
                  <span className="rvh-lightbox-counter">
                    {t("modal.galleryCount", {
                      current: lightboxState.index + 1,
                      total: lightboxState.images.length,
                    })}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="rvh-icon-btn rvh-lightbox-close"
                onClick={() => setLightboxState(null)}
                aria-label={t("action.close")}
              >
                <IconClose size={18} />
              </button>
            </div>
            <div className="rvh-lightbox-image-wrap">
              {lightboxState.images.length > 1 && (
                <button
                  type="button"
                  className="rvh-lightbox-nav rvh-lightbox-nav--prev"
                  onClick={() =>
                    setLightboxState((prev) =>
                      prev
                        ? {
                            ...prev,
                            index:
                              (prev.index - 1 + prev.images.length) %
                              prev.images.length,
                          }
                        : null
                    )
                  }
                  aria-label="Previous"
                >
                  <IconChevronLeft size={20} />
                </button>
              )}
              {isVideoMediaUrl(lightboxState.images[lightboxState.index]) ? (
                <video
                  src={lightboxState.images[lightboxState.index]}
                  className="rvh-lightbox-img"
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls
                />
              ) : (
                <img
                  src={lightboxState.images[lightboxState.index]}
                  alt={lightboxState.title}
                  className="rvh-lightbox-img"
                />
              )}
              {lightboxState.images.length > 1 && (
                <button
                  type="button"
                  className="rvh-lightbox-nav rvh-lightbox-nav--next"
                  onClick={() =>
                    setLightboxState((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index + 1) % prev.images.length,
                          }
                        : null
                    )
                  }
                  aria-label="Next"
                >
                  <IconChevronRight size={20} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export class CharacterSheetsView extends ItemView {
  private root: Root | null = null;
  private unsubscribe: (() => void) | null = null;
  private host: HubViewHost;
  private persistedPcPath?: string;
  private pendingPcSelection?: { pcPath: string; nonce: number };
  private selectionNonce = 0;

  constructor(leaf: WorkspaceLeaf, host: HubViewHost) {
    super(leaf);
    this.host = host;
  }

  getViewType(): string {
    return CHARACTER_SHEETS_VIEW_TYPE;
  }

  getDisplayText(): string {
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    const lang = resolveLanguage(this.host.settings.language, locale);
    return translate(lang, "sheets.title");
  }

  getIcon(): string {
    return "shield";
  }

  getState(): Record<string, unknown> {
    return {
      ...super.getState(),
      pcPath: this.persistedPcPath,
    };
  }

  async setState(
    state: unknown,
    result: ViewStateResult
  ): Promise<void> {
    if (state && typeof state === "object") {
      const rec = state as Record<string, unknown>;
      if (typeof rec.pcPath === "string" && rec.pcPath.trim().length > 0) {
        this.persistedPcPath = rec.pcPath.trim();
      }
    }
    await super.setState(state, result);
    this.renderApp();
  }

  selectCharacter(pcPath: string): void {
    this.persistedPcPath = pcPath;
    this.selectionNonce += 1;
    this.pendingPcSelection = { pcPath, nonce: this.selectionNonce };
    this.renderApp();
  }

  async onOpen(): Promise<void> {
    const container = this.containerEl.children[1] as HTMLElement;
    container.empty();
    container.addClass("rvh-view-container");
    this.root = createRoot(container);
    this.renderApp();
    this.unsubscribe = this.host.subscribe(() => {
      this.renderApp();
    });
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

  private handleSelectedPcPersist = (pcPath?: string): void => {
    this.persistedPcPath = pcPath;
  };

  private renderApp(): void {
    if (!this.root) return;
    const obsidianLocale =
      typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    this.root.render(
      <CharacterSheetsApp
        app={this.app}
        plugin={this.host}
        index={this.host.index}
        settings={this.host.settings}
        obsidianLocale={obsidianLocale}
        initialPcPath={this.persistedPcPath}
        pendingPcSelection={this.pendingPcSelection}
        onSelectedPcPersist={this.handleSelectedPcPersist}
      />
    );
  }
}
