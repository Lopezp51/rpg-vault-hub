import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  getLanguage,
  ItemView,
  Notice,
  type App,
  type TFile,
  type WorkspaceLeaf,
} from "obsidian";
import {
  addTracker,
  adjustTracker,
  applyDamage,
  applyHeal,
  applyLongRest,
  applyShortRest,
  applyTempHp,
  normalizeCombatState,
  removeTracker,
  setTrackerCurrent,
  toggleDeathSave,
  toggleHitDie,
  type CharacterCombatState,
  type ResourceResetMode,
  type ResourceTracker,
} from "../data/characterTrackers";
import {
  isVideoMediaRef,
  resolveBackpackItems,
} from "../data/inventory";
import { buildCampaignThemeVars } from "../data/themes";
import {
  extractQuickCombatSections,
  extractSheetKpisFromFrontmatter,
  type QuickCombatSections,
  type QuickSheetKpis,
} from "../data/ttrpgQuickSheet";
import {
  buildD20RollFormula,
  extractSheetCombatProfile,
  formatSignedBonus,
  parseSignedBonus,
  resolveWeaponCombatStats,
  type AbilityKey,
  type ResolvedWeaponCombat,
  type SheetCombatProfile,
} from "../data/weaponCombat";
import type {
  HubSettings,
  InventoryItemCategory,
  PcRecord,
  ResolvedInventoryItem,
  SatelliteNote,
  VaultIndex,
} from "../data/types";
import {
  resolveLanguage,
  t as translate,
  type TranslationKey,
} from "../i18n/index";
import { isTtrpgToolkitPluginAvailable } from "../services/characterSheetBridge";
import { updateEntityFrontmatter } from "../services/frontmatterWriter";
import {
  loadCharacterBackpack,
  resolveBackpackNoteTargetPath,
} from "../services/inventoryService";
import { resolveVaultImageSrc } from "../services/vaultScanner";
import {
  HubProvider,
  type HubContextValue,
  type HubPluginApi,
} from "./HubContext";
import {
  IconArmor,
  IconBackpack,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconDiamond,
  IconExternalLink,
  IconFileText,
  IconFlame,
  IconFlask,
  IconGem,
  IconHeartPulse,
  IconImage,
  IconMinus,
  IconMoon,
  IconPackage,
  IconPlus,
  IconQuote,
  IconShield,
  IconSparkles,
  IconSun,
  IconSword,
  IconTrash,
  IconZap,
} from "./icons";
import { Lightbox } from "./Lightbox";
import { MarkdownBody } from "./MarkdownBody";
import { SyncedTtrpgBlocks } from "./SyncedTtrpgBlocks";

export const CHARACTER_PANE_VIEW_TYPE = "rpg-vault-character-pane";

export interface CharacterPaneHost extends HubPluginApi {
  subscribe: (listener: () => void) => () => void;
}

type CharPaneTab = "combat" | "reminders" | "quotes" | "dossier";

const EQUIPPED_CATEGORY_ORDER: Record<InventoryItemCategory, number> = {
  weapon: 0,
  shield: 1,
  armor: 2,
  magic: 3,
  consumable: 4,
  quest: 5,
  treasure: 6,
  gear: 7,
};

const EMPTY_QUICK_SECTIONS: QuickCombatSections = {
  healthBlocks: [],
  spellSlotBlocks: [],
  chargeBlocks: [],
  healthMarkdown: "",
  spellSlotsMarkdown: "",
  chargesMarkdown: "",
  hasAnyTtrpgBlocks: false,
};

function formatAbilityShort(ab: AbilityKey, isPt: boolean): string {
  if (isPt) {
    switch (ab) {
      case "str":
        return "FOR";
      case "dex":
        return "DES";
      case "con":
        return "CON";
      case "int":
        return "INT";
      case "wis":
        return "SAB";
      case "cha":
        return "CAR";
    }
  }
  return ab.toUpperCase();
}

function buildWeaponBreakdownText(
  stats: ResolvedWeaponCombat,
  isPt: boolean
): string {
  const parts: string[] = [];
  if (stats.abilityUsed && stats.abilityMod !== undefined) {
    parts.push(
      `${formatAbilityShort(stats.abilityUsed, isPt)} ${formatSignedBonus(stats.abilityMod)}`
    );
  }
  if (stats.proficiencyBonus !== undefined) {
    parts.push(`Prof ${formatSignedBonus(stats.proficiencyBonus)}`);
  }
  if (stats.magicBonus > 0) {
    parts.push(`+${stats.magicBonus}`);
  }
  if (stats.properties.length > 0) {
    parts.push(stats.properties.join(", "));
  }
  if (stats.damageType) {
    parts.push(stats.damageType);
  }
  return parts.join(" · ");
}

function stripFrontmatter(raw: string): string {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
}

function renderEquippedCategoryIcon(category: InventoryItemCategory): React.ReactNode {
  switch (category) {
    case "weapon":
      return <IconSword size={14} />;
    case "shield":
      return <IconShield size={14} />;
    case "armor":
      return <IconArmor size={14} />;
    case "consumable":
      return <IconFlask size={14} />;
    case "magic":
    case "treasure":
      return <IconGem size={14} />;
    default:
      return <IconPackage size={14} />;
  }
}

interface CharacterPaneAppProps {
  app: App;
  host: CharacterPaneHost;
  index: VaultIndex;
  settings: HubSettings;
  obsidianLocale: string;
  requestedPcPath?: string;
}

const CharacterPaneApp: React.FC<CharacterPaneAppProps> = ({
  app,
  host,
  index,
  settings,
  obsidianLocale,
  requestedPcPath,
}) => {
  const [isDark, setIsDark] = useState<boolean>(() =>
    document.body.classList.contains("theme-dark")
  );

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.body.classList.contains("theme-dark"));
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  const lang = useMemo(
    () => resolveLanguage(settings.language, obsidianLocale),
    [settings.language, obsidianLocale]
  );

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(lang, key, params),
    [lang]
  );

  // Prioritize pinned sheet PC, then isMine PCs matching active campaign
  const orderedPcs = useMemo(() => {
    const activeSlug = settings.lastActiveCampaignSlug;
    const pinnedPath = settings.pinnedSheetPcPath;
    return [...index.pcs].sort((a, b) => {
      const aPin = pinnedPath && a.path === pinnedPath ? 1 : 0;
      const bPin = pinnedPath && b.path === pinnedPath ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      const aActiveMine =
        a.isMine && activeSlug && a.campaignSlug === activeSlug ? 2 : a.isMine ? 1 : 0;
      const bActiveMine =
        b.isMine && activeSlug && b.campaignSlug === activeSlug ? 2 : b.isMine ? 1 : 0;
      if (aActiveMine !== bActiveMine) return bActiveMine - aActiveMine;
      return a.title.localeCompare(b.title);
    });
  }, [index.pcs, settings.lastActiveCampaignSlug, settings.pinnedSheetPcPath]);

  const [selectedPcPath, setSelectedPcPath] = useState<string>(
    () => requestedPcPath ?? orderedPcs[0]?.path ?? ""
  );
  const [activeTab, setActiveTab] = useState<CharPaneTab>("combat");
  const [portraitIdx, setPortraitIdx] = useState<number>(0);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);
  const [hpInput, setHpInput] = useState<string>("5");
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [copiedRollKey, setCopiedRollKey] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingSyncRef = useRef<{ path: string; until: number } | null>(null);
  const lastPcPathRef = useRef<string>("");
  const viewInstanceIdRef = useRef<string>(
    `quick-pane-${Math.random().toString(36).slice(2, 10)}`
  );

  // Live synced data from Ficha.md (`ttrpg-ui-toolkit`) and Mochila.md
  const [sheetKpis, setSheetKpis] = useState<QuickSheetKpis>({});
  const [sheetCombatProfile, setSheetCombatProfile] = useState<
    SheetCombatProfile | undefined
  >(undefined);
  const [sheetAccent, setSheetAccent] = useState<string | undefined>(undefined);
  const [quickSections, setQuickSections] =
    useState<QuickCombatSections>(EMPTY_QUICK_SECTIONS);
  const [sheetFileRev, setSheetFileRev] = useState<number>(0);
  const [stateSyncNonce, setStateSyncNonce] = useState<number>(0);
  const [backpackRev, setBackpackRev] = useState<number>(0);
  const [equippedItems, setEquippedItems] = useState<ResolvedInventoryItem[]>([]);

  // Local optimistic state synced from selectedPc (fallback when PC has no Ficha.md)
  const selectedPc: PcRecord | undefined = useMemo(() => {
    if (selectedPcPath) {
      const match = orderedPcs.find((p) => p.path === selectedPcPath);
      if (match) return match;
    }
    return orderedPcs[0];
  }, [orderedPcs, selectedPcPath]);

  useEffect(() => {
    if (requestedPcPath && orderedPcs.some((p) => p.path === requestedPcPath)) {
      setSelectedPcPath(requestedPcPath);
    }
  }, [requestedPcPath, orderedPcs]);

  useEffect(() => {
    if (
      orderedPcs.length > 0 &&
      !orderedPcs.some((p) => p.path === selectedPcPath)
    ) {
      setSelectedPcPath(orderedPcs[0].path);
    }
  }, [orderedPcs, selectedPcPath]);

  const toolkitAvailable = isTtrpgToolkitPluginAvailable(app);

  const [combatState, setCombatState] = useState<CharacterCombatState>(() =>
    normalizeCombatState(
      selectedPc?.combat,
      selectedPc?.sheetSummary,
      selectedPc?.level
    )
  );
  const [trackers, setTrackers] = useState<ResourceTracker[]>(
    () => selectedPc?.trackers ?? []
  );

  // Inline "Add Resource" form state (fallback mode)
  const [addingTracker, setAddingTracker] = useState<boolean>(false);
  const [newTrackerLabel, setNewTrackerLabel] = useState<string>("");
  const [newTrackerMax, setNewTrackerMax] = useState<string>("3");
  const [newTrackerReset, setNewTrackerReset] =
    useState<ResourceResetMode>("long");

  // Satellite notes content cache
  const [satelliteContent, setSatelliteContent] = useState<string>("");
  const [loadingSatellite, setLoadingSatellite] = useState<boolean>(false);

  // Sync combat + trackers when switching PC or on external disk edits
  useEffect(() => {
    if (!selectedPc) return;
    const switchedPc = lastPcPathRef.current !== selectedPc.path;
    lastPcPathRef.current = selectedPc.path;

    const pending = pendingSyncRef.current;
    if (
      !switchedPc &&
      pending &&
      pending.path === selectedPc.path &&
      Date.now() < pending.until
    ) {
      return;
    }

    setCombatState(
      normalizeCombatState(
        selectedPc.combat,
        selectedPc.sheetSummary,
        selectedPc.level
      )
    );
    setTrackers(selectedPc.trackers ?? []);
  }, [selectedPc]);

  useEffect(() => {
    setPortraitIdx(0);
    setLightboxOpen(false);
    setAddingTracker(false);
    setExpandedItemId(null);
  }, [selectedPc?.path]);

  // Watch Ficha.md & Mochila.md metadata changes so KPIs, blocks, and equipped gear stay live
  useEffect(() => {
    if (!selectedPc) return;
    const sheetPath = selectedPc.sheetNotePath;
    const backpackPath = resolveBackpackNoteTargetPath(selectedPc);

    let sheetTimer: number | null = null;
    let bpTimer: number | null = null;

    const metaRef = app.metadataCache.on("changed", (file: TFile) => {
      if (sheetPath && file.path === sheetPath) {
        if (sheetTimer !== null) window.clearTimeout(sheetTimer);
        sheetTimer = window.setTimeout(() => {
          sheetTimer = null;
          setSheetFileRev((n) => n + 1);
        }, 160);
      }
      if (file.path === backpackPath || (sheetPath && file.path === sheetPath)) {
        if (bpTimer !== null) window.clearTimeout(bpTimer);
        bpTimer = window.setTimeout(() => {
          bpTimer = null;
          setBackpackRev((n) => n + 1);
        }, 180);
      }
    });

    return () => {
      if (sheetTimer !== null) window.clearTimeout(sheetTimer);
      if (bpTimer !== null) window.clearTimeout(bpTimer);
      app.metadataCache.offref(metaRef);
    };
  }, [app, selectedPc]);

  // Subscribe to real-time cross-view TTRPG state bus & tab focus changes
  useEffect(() => {
    const activeSheetPath = selectedPc?.sheetNotePath;
    if (!activeSheetPath) return;

    const unsub = host.subscribeTtrpgState((changedPath, sourceId) => {
      if (
        changedPath === activeSheetPath &&
        sourceId !== viewInstanceIdRef.current
      ) {
        setStateSyncNonce((n) => n + 1);
      }
    });

    const leafRef = app.workspace.on("active-leaf-change", (leaf) => {
      if (leaf?.view?.getViewType() === CHARACTER_PANE_VIEW_TYPE) {
        setStateSyncNonce((n) => n + 1);
        setBackpackRev((n) => n + 1);
      }
    });

    return () => {
      unsub();
      app.workspace.offref(leafRef);
    };
  }, [app, host, selectedPc?.sheetNotePath]);

  // Parse Ficha.md KPIs + combat-only TTRPG code blocks (Health, Spell Slots, Ability Charges)
  useEffect(() => {
    const sheetPath = selectedPc?.sheetNotePath;
    if (!sheetPath) {
      setSheetKpis({});
      setSheetCombatProfile(undefined);
      setSheetAccent(undefined);
      setQuickSections(EMPTY_QUICK_SECTIONS);
      return;
    }

    let cancelled = false;
    const abstract = app.vault.getAbstractFileByPath(sheetPath);
    if (abstract && "extension" in abstract) {
      const sheetFile = abstract as TFile;
      const fm = app.metadataCache.getFileCache(sheetFile)?.frontmatter as
        | Record<string, unknown>
        | undefined;
      const kpis = extractSheetKpisFromFrontmatter(fm);
      setSheetKpis(kpis);
      const rawAccent = fm?.accent ?? fm?.cor;
      setSheetAccent(
        typeof rawAccent === "string" && rawAccent.trim().length > 0
          ? rawAccent.trim()
          : undefined
      );

      void app.vault.cachedRead(sheetFile).then((raw) => {
        if (cancelled) return;
        setQuickSections(extractQuickCombatSections(raw));
        setSheetCombatProfile(
          extractSheetCombatProfile(raw, kpis.level ?? selectedPc?.level)
        );
      });
    } else {
      setSheetKpis({});
      setSheetCombatProfile(undefined);
      setSheetAccent(undefined);
      setQuickSections(EMPTY_QUICK_SECTIONS);
    }

    return () => {
      cancelled = true;
    };
  }, [app, selectedPc?.sheetNotePath, selectedPc?.level, sheetFileRev]);

  // Load equipped items from Mochila.md + 3-layer compendium/campaign resolver
  useEffect(() => {
    if (!selectedPc) {
      setEquippedItems([]);
      return;
    }
    let cancelled = false;

    void loadCharacterBackpack(app, selectedPc)
      .then((loaded) => {
        if (cancelled) return;
        const resolved = resolveBackpackItems(
          loaded.state,
          selectedPc,
          index.items
        );
        const equipped = resolved
          .filter((item) => item.equipped)
          .sort((a, b) => {
            const catDiff =
              (EQUIPPED_CATEGORY_ORDER[a.category] ?? 99) -
              (EQUIPPED_CATEGORY_ORDER[b.category] ?? 99);
            if (catDiff !== 0) return catDiff;
            const attDiff = (b.attuned ? 1 : 0) - (a.attuned ? 1 : 0);
            if (attDiff !== 0) return attDiff;
            return a.name.localeCompare(b.name);
          });
        setEquippedItems(equipped);
      })
      .catch(() => {
        if (!cancelled) setEquippedItems([]);
      });

    return () => {
      cancelled = true;
    };
  }, [app, selectedPc, index.items, backpackRev]);

  const handleTtrpgInteraction = useCallback(() => {
    const activeSheetPath = selectedPc?.sheetNotePath;
    if (!activeSheetPath) return;
    host.notifyTtrpgStateChanged(activeSheetPath, viewInstanceIdRef.current);
  }, [host, selectedPc?.sheetNotePath]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const copyRollFormula = useCallback(
    (cmd: string, key: string) => {
      const markCopied = () => {
        setCopiedRollKey(key);
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          copyTimerRef.current = null;
          setCopiedRollKey(null);
        }, 1250);
        new Notice(t("combat.roll.copiedNotice", { cmd }));
      };

      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        void navigator.clipboard.writeText(cmd).then(markCopied).catch(() => {
          markCopied();
        });
      } else {
        markCopied();
      }
    },
    [t]
  );

  const remindersNote: SatelliteNote | undefined = useMemo(
    () => selectedPc?.satelliteNotes.find((n) => n.kind === "reminders"),
    [selectedPc]
  );
  const quotesNote: SatelliteNote | undefined = useMemo(
    () => selectedPc?.satelliteNotes.find((n) => n.kind === "quotes"),
    [selectedPc]
  );

  const activeSatelliteNote =
    activeTab === "reminders"
      ? remindersNote
      : activeTab === "quotes"
      ? quotesNote
      : undefined;

  useEffect(() => {
    if (!activeSatelliteNote) {
      setSatelliteContent("");
      setLoadingSatellite(false);
      return;
    }
    let cancelled = false;
    setLoadingSatellite(true);
    const abstract = app.vault.getAbstractFileByPath(activeSatelliteNote.path);
    if (abstract && "extension" in abstract) {
      void app.vault
        .cachedRead(abstract as TFile)
        .then((raw) => {
          if (!cancelled) setSatelliteContent(stripFrontmatter(raw));
        })
        .finally(() => {
          if (!cancelled) setLoadingSatellite(false);
        });
    } else {
      setSatelliteContent("");
      setLoadingSatellite(false);
    }
    return () => {
      cancelled = true;
    };
  }, [app, activeSatelliteNote]);

  const persistCombatAndTrackers = useCallback(
    (
      nextCombat: CharacterCombatState,
      nextTrackers: ResourceTracker[],
      noticeMsg?: string
    ) => {
      if (!selectedPc) return;
      const targetPath = selectedPc.path;
      setCombatState(nextCombat);
      setTrackers(nextTrackers);
      pendingSyncRef.current = { path: targetPath, until: Date.now() + 1500 };

      writeQueueRef.current = writeQueueRef.current
        .then(async () => {
          await updateEntityFrontmatter(app, targetPath, {
            combat: nextCombat,
            trackers: nextTrackers,
          });
          pendingSyncRef.current = {
            path: targetPath,
            until: Date.now() + 1000,
          };
          if (noticeMsg) {
            new Notice(noticeMsg);
          }
        })
        .catch((err) => {
          const message = err instanceof Error ? err.message : String(err);
          new Notice(t("create.errorGeneric", { message }));
        });
    },
    [app, selectedPc, t]
  );

  const parsedAmount = useMemo(() => {
    const n = Number(hpInput);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }, [hpInput]);

  const handleHeal = () => {
    const next = applyHeal(combatState, parsedAmount || 1);
    void persistCombatAndTrackers(next, trackers);
  };

  const handleDamage = () => {
    const next = applyDamage(combatState, parsedAmount || 1);
    void persistCombatAndTrackers(next, trackers);
  };

  const handleTempHp = () => {
    const next = applyTempHp(combatState, parsedAmount);
    void persistCombatAndTrackers(next, trackers);
  };

  const handleToggleHitDie = (idx: number) => {
    const next = toggleHitDie(combatState, idx);
    void persistCombatAndTrackers(next, trackers);
  };

  const handleToggleDeathSave = (kind: "success" | "failure", idx: number) => {
    const next = toggleDeathSave(combatState, kind, idx);
    void persistCombatAndTrackers(next, trackers);
  };

  const handleShortRest = () => {
    const res = applyShortRest(combatState, trackers);
    void persistCombatAndTrackers(
      res.combat,
      res.trackers,
      t("charPane.shortRestNotice")
    );
  };

  const handleLongRest = () => {
    const res = applyLongRest(combatState, trackers);
    void persistCombatAndTrackers(
      res.combat,
      res.trackers,
      t("charPane.longRestNotice")
    );
  };

  const handleAdjustTracker = (id: string, delta: number) => {
    const nextTrackers = adjustTracker(trackers, id, delta);
    void persistCombatAndTrackers(combatState, nextTrackers);
  };

  const handlePipClick = (tr: ResourceTracker, pipIndex: number) => {
    const nextVal = pipIndex < tr.current ? pipIndex : pipIndex + 1;
    const nextTrackers = setTrackerCurrent(trackers, tr.id, nextVal);
    void persistCombatAndTrackers(combatState, nextTrackers);
  };

  const handleAddTrackerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newTrackerLabel.trim();
    if (!label) return;
    const maxVal = Math.max(1, Number(newTrackerMax) || 1);
    const nextTrackers = addTracker(trackers, {
      label,
      max: maxVal,
      resetOn: newTrackerReset,
    });
    setNewTrackerLabel("");
    setNewTrackerMax("3");
    setNewTrackerReset("long");
    setAddingTracker(false);
    void persistCombatAndTrackers(combatState, nextTrackers);
  };

  const handleRemoveTracker = (id: string) => {
    const nextTrackers = removeTracker(trackers, id);
    void persistCombatAndTrackers(combatState, nextTrackers);
  };

  const resolveImageSrc = useCallback(
    (imageRef: string | undefined, sourcePath: string) =>
      resolveVaultImageSrc(app, imageRef, sourcePath),
    [app]
  );

  const openNote = useCallback(
    async (path: string) => {
      await app.workspace.openLinkText(path, "", false);
    },
    [app]
  );

  const portraitUrls = useMemo(() => {
    if (!selectedPc) return [];
    const bookCover = selectedPc.grimoire?.coverImage?.trim().toLowerCase();
    const urls: string[] = [];
    for (const ref of selectedPc.gallery) {
      if (bookCover && ref.trim().toLowerCase() === bookCover) continue;
      const resolved = resolveImageSrc(ref, selectedPc.path);
      if (resolved && !urls.includes(resolved)) urls.push(resolved);
    }
    if (
      urls.length === 0 &&
      selectedPc.cover &&
      (!bookCover || selectedPc.cover.trim().toLowerCase() !== bookCover)
    ) {
      const resolved = resolveImageSrc(selectedPc.cover, selectedPc.path);
      if (resolved) urls.push(resolved);
    }
    return urls;
  }, [selectedPc, resolveImageSrc]);

  const campaignAccent = useMemo(() => {
    if (!selectedPc) return undefined;
    return index.campaigns.find((c) => c.slug === selectedPc.campaignSlug)
      ?.accent;
  }, [selectedPc, index.campaigns]);

  const themeStyle = useMemo(
    () =>
      buildCampaignThemeVars(
        sheetAccent ?? campaignAccent,
        settings.dynamicCampaignTheme,
        isDark
      ) as React.CSSProperties,
    [sheetAccent, campaignAccent, settings.dynamicCampaignTheme, isDark]
  );

  const hubContextValue: HubContextValue = useMemo(
    () => ({
      app,
      plugin: host,
      index,
      settings,
      lang,
      isDark,
      t,
      refresh: async () => {
        await host.refreshIndex();
      },
      openNote,
      updateSettings: async (patch) => {
        await host.saveSettings(patch);
      },
      resolveImageSrc,
      openEntity: (entity) => {
        void openNote(entity.path);
      },
      openEntityByPath: (path) => {
        if (index.byPath[path]) {
          void openNote(path);
          return true;
        }
        return false;
      },
      openEntityByName: () => false,
    }),
    [app, host, index, settings, lang, isDark, t, openNote, resolveImageSrc]
  );

  const rootClasses = [
    "rvh-root",
    "rvh-char-pane-root",
    settings.themePreset === "parchment"
      ? "rvh-theme-parchment"
      : "rvh-theme-native",
    isDark ? "rvh-dark" : "rvh-light",
  ].join(" ");

  const hpPct =
    combatState.maxHp > 0
      ? Math.max(0, Math.min(100, (combatState.hp / combatState.maxHp) * 100))
      : 0;
  const hpTone =
    hpPct > 55 ? "healthy" : hpPct > 25 ? "wounded" : "critical";

  const remainingHitDice = Math.max(
    0,
    combatState.hitDiceTotal - combatState.hitDiceUsed
  );

  // Merged identity & combat KPIs (Ficha.md takes precedence when linked)
  const raceDisplay = sheetKpis.race ?? combatState.race;
  const classDisplay =
    sheetKpis.className ??
    selectedPc?.className ??
    selectedPc?.sheetSummary?.classSummary;
  const subclassDisplay = sheetKpis.subclass ?? combatState.subclass;
  const alignmentDisplay = sheetKpis.alignment ?? combatState.alignment;
  const levelDisplay =
    sheetKpis.level ?? selectedPc?.level ?? selectedPc?.sheetSummary?.level;
  const initiativeDisplay = sheetKpis.initiative ?? combatState.initiative;
  const spellDcDisplay = sheetKpis.spellDc ?? combatState.spellDc;
  const acDisplay = sheetKpis.ac ?? combatState.ac;

  const hasSheet5e = Boolean(
    selectedPc?.characterSheet || selectedPc?.characterId
  );
  const isSyncedWithTtrpgSheet = Boolean(
    selectedPc?.sheetNotePath &&
      toolkitAvailable &&
      quickSections.hasAnyTtrpgBlocks
  );
  const hasSyncedHealth = Boolean(
    selectedPc?.sheetNotePath &&
      toolkitAvailable &&
      quickSections.healthMarkdown.length > 0
  );
  const hasSyncedSpellSlots = Boolean(
    selectedPc?.sheetNotePath &&
      toolkitAvailable &&
      quickSections.spellSlotsMarkdown.length > 0
  );
  const hasSyncedCharges = Boolean(
    selectedPc?.sheetNotePath &&
      toolkitAvailable &&
      quickSections.chargesMarkdown.length > 0
  );

  return (
    <HubProvider value={hubContextValue}>
      <div className={rootClasses} style={themeStyle}>
        {!selectedPc ? (
          <div className="rvh-char-pane-empty">
            <div className="rvh-empty-emblem">
              <IconShield size={28} />
            </div>
            <h3>{t("charPane.title")}</h3>
            <p className="rvh-muted-copy">{t("charPane.empty")}</p>
            <button
              type="button"
              className="rvh-btn rvh-btn--primary rvh-btn--sm"
              onClick={() => host.openCreateEntityModal("pc")}
            >
              <IconPlus size={13} />
              <span>{t("party.addPc")}</span>
            </button>
          </div>
        ) : (
          <div className="rvh-char-pane-scroll">
            {/* Top Bar: PC Selector + Quick Backpack / Full Sheet / Note Actions */}
            <header className="rvh-char-pane-topbar">
              <select
                className="rvh-char-pane-select"
                aria-label={t("charPane.selectCharacter")}
                value={selectedPc.path}
                onChange={(e) => setSelectedPcPath(e.target.value)}
              >
                {orderedPcs.map((pc) => (
                  <option key={pc.path} value={pc.path}>
                    {pc.isMine ? "★ " : ""}
                    {pc.title}
                    {pc.campaign ? ` (${pc.campaign})` : ""}
                  </option>
                ))}
              </select>

              <div className="rvh-char-pane-top-actions">
                <button
                  type="button"
                  className="rvh-icon-btn rvh-icon-btn--sm"
                  onClick={() => host.openBackpackModal(selectedPc.path)}
                  title={t("charPane.openBackpack")}
                  aria-label={t("charPane.openBackpack")}
                >
                  <IconBackpack size={13} />
                </button>
                {selectedPc.sheetNotePath && (
                  <button
                    type="button"
                    className="rvh-icon-btn rvh-icon-btn--sm"
                    onClick={() => void host.activateSheetsView(selectedPc.path)}
                    title={t("charPane.openFullSheet")}
                    aria-label={t("charPane.openFullSheet")}
                  >
                    <IconShield size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className="rvh-icon-btn rvh-icon-btn--sm"
                  onClick={() => void openNote(selectedPc.path)}
                  title={t("action.openNote")}
                  aria-label={t("action.openNote")}
                >
                  <IconExternalLink size={13} />
                </button>
              </div>
            </header>

            {/* Hero Portrait + Carousel */}
            <section className="rvh-char-pane-hero">
              <div className="rvh-char-pane-portrait-frame">
                {portraitUrls.length > 0 ? (
                  <>
                    <img
                      src={portraitUrls[portraitIdx] ?? portraitUrls[0]}
                      alt={selectedPc.title}
                      className="rvh-char-pane-portrait-img"
                      onClick={() => setLightboxOpen(true)}
                    />
                    <button
                      type="button"
                      className="rvh-char-pane-zoom"
                      onClick={() => setLightboxOpen(true)}
                      aria-label={t("action.openGallery")}
                    >
                      <IconImage size={12} />
                      {portraitUrls.length > 1 && (
                        <span>
                          {portraitIdx + 1}/{portraitUrls.length}
                        </span>
                      )}
                    </button>
                    {portraitUrls.length > 1 && (
                      <>
                        <button
                          type="button"
                          className="rvh-char-pane-nav rvh-char-pane-nav--prev"
                          aria-label={t("action.prev")}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPortraitIdx(
                              (prev) =>
                                (prev - 1 + portraitUrls.length) %
                                portraitUrls.length
                            );
                          }}
                        >
                          <IconChevronLeft size={14} />
                        </button>
                        <button
                          type="button"
                          className="rvh-char-pane-nav rvh-char-pane-nav--next"
                          aria-label={t("action.next")}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPortraitIdx(
                              (prev) => (prev + 1) % portraitUrls.length
                            );
                          }}
                        >
                          <IconChevronRight size={14} />
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <div className="rvh-char-pane-portrait-fallback">
                    <IconShield size={36} />
                    <span>{selectedPc.title}</span>
                  </div>
                )}
              </div>

              {/* Character Name + Identity & Synced Combat Badges */}
              <div className="rvh-char-pane-identity">
                <div className="rvh-char-pane-name-row">
                  <h2 className="rvh-char-pane-name">{selectedPc.title}</h2>
                  {isSyncedWithTtrpgSheet ? (
                    <span className="rvh-sync-pill" title={t("charPane.syncedBadge")}>
                      <span className="rvh-sync-dot" />
                      <span>{t("charPane.syncedBadge")}</span>
                    </span>
                  ) : selectedPc.isMine ? (
                    <span className="rvh-mine-pill">
                      <IconSparkles size={10} />
                      <span>{t("characters.mineBadge")}</span>
                    </span>
                  ) : null}
                </div>

                {selectedPc.campaign && (
                  <p className="rvh-char-pane-campaign">{selectedPc.campaign}</p>
                )}

                {/* Identity Pills: Race, Class, Subclass, Alignment */}
                <div className="rvh-char-pane-tags">
                  {raceDisplay && (
                    <span className="rvh-char-meta-chip">
                      <em>{t("charPane.badge.race")}</em>
                      <strong>{raceDisplay}</strong>
                    </span>
                  )}
                  {classDisplay && (
                    <span className="rvh-char-meta-chip">
                      <em>{t("charPane.badge.class")}</em>
                      <strong>{classDisplay}</strong>
                    </span>
                  )}
                  {subclassDisplay && (
                    <span className="rvh-char-meta-chip">
                      <em>{t("charPane.badge.subclass")}</em>
                      <strong>{subclassDisplay}</strong>
                    </span>
                  )}
                  {alignmentDisplay && (
                    <span className="rvh-char-meta-chip">
                      <em>{t("charPane.badge.alignment")}</em>
                      <strong>{alignmentDisplay}</strong>
                    </span>
                  )}
                </div>

                {/* Key Combat Strip: Level, Initiative, Spell DC, AC */}
                <div className="rvh-char-kpi-strip">
                  {levelDisplay !== undefined && (
                    <div className="rvh-char-kpi-box">
                      <span>{t("charPane.badge.level")}</span>
                      <strong>{levelDisplay}</strong>
                    </div>
                  )}
                  {(() => {
                    const initNum = parseSignedBonus(initiativeDisplay);
                    const initCmd =
                      initNum !== undefined
                        ? buildD20RollFormula(initNum)
                        : undefined;
                    if (!initCmd) {
                      return (
                        <div className="rvh-char-kpi-box">
                          <span>{t("charPane.badge.initiative")}</span>
                          <strong>{initiativeDisplay ?? "—"}</strong>
                        </div>
                      );
                    }
                    const copied = copiedRollKey === "kpi-init";
                    return (
                      <button
                        type="button"
                        className={
                          copied
                            ? "rvh-char-kpi-box rvh-char-kpi-box--clickable rvh-char-kpi-box--copied"
                            : "rvh-char-kpi-box rvh-char-kpi-box--clickable"
                        }
                        onClick={() => copyRollFormula(initCmd, "kpi-init")}
                        title={t("combat.roll.copyInitTitle", { cmd: initCmd })}
                        aria-label={t("combat.roll.copyInitTitle", {
                          cmd: initCmd,
                        })}
                      >
                        <span>{t("charPane.badge.initiative")}</span>
                        <strong>{copied ? "✓" : initiativeDisplay}</strong>
                      </button>
                    );
                  })()}
                  <div className="rvh-char-kpi-box">
                    <span>{t("charPane.badge.spellDc")}</span>
                    <strong>
                      {spellDcDisplay !== undefined ? spellDcDisplay : "—"}
                    </strong>
                  </div>
                  <div className="rvh-char-kpi-box rvh-char-kpi-box--ac">
                    <span>{t("charPane.badge.ac")}</span>
                    <strong>{acDisplay !== undefined ? acDisplay : "—"}</strong>
                  </div>
                </div>
              </div>
            </section>

            {/* Compact Sub-Tabs: Combate | Lembretes | Quotes | Dossiê */}
            <nav className="rvh-char-pane-tabs">
              <button
                type="button"
                className={
                  activeTab === "combat"
                    ? "rvh-char-tab rvh-char-tab--active"
                    : "rvh-char-tab"
                }
                onClick={() => setActiveTab("combat")}
              >
                <IconHeartPulse size={12} />
                <span>{t("charPane.tabCombat")}</span>
              </button>
              <button
                type="button"
                className={
                  activeTab === "reminders"
                    ? "rvh-char-tab rvh-char-tab--active"
                    : "rvh-char-tab"
                }
                onClick={() => setActiveTab("reminders")}
              >
                <IconCheck size={12} />
                <span>{t("charPane.tabReminders")}</span>
              </button>
              <button
                type="button"
                className={
                  activeTab === "quotes"
                    ? "rvh-char-tab rvh-char-tab--active"
                    : "rvh-char-tab"
                }
                onClick={() => setActiveTab("quotes")}
              >
                <IconQuote size={12} />
                <span>{t("charPane.tabQuotes")}</span>
              </button>
              <button
                type="button"
                className={
                  activeTab === "dossier"
                    ? "rvh-char-tab rvh-char-tab--active"
                    : "rvh-char-tab"
                }
                onClick={() => setActiveTab("dossier")}
              >
                <IconFileText size={12} />
                <span>{t("charPane.tabDossier")}</span>
              </button>
            </nav>

            {/* Sub-Tab Body */}
            <div className="rvh-char-pane-body">
              {activeTab === "combat" && (
                <>
                  {/* 1. Health & Rests (Live-Synced with Ficha.md when linked, else native fallback) */}
                  {hasSyncedHealth && selectedPc.sheetNotePath ? (
                    <section className="rvh-char-card rvh-char-card--synced">
                      <div className="rvh-char-card-head">
                        <span className="rvh-char-card-title">
                          <IconHeartPulse size={14} />
                          <span>{t("charPane.healthTitle")}</span>
                        </span>
                      </div>
                      <SyncedTtrpgBlocks
                        app={app}
                        sheetPath={selectedPc.sheetNotePath}
                        markdown={quickSections.healthMarkdown}
                        syncNonce={stateSyncNonce}
                        onLocalInteraction={handleTtrpgInteraction}
                        className="rvh-quick-health-blocks"
                      />
                    </section>
                  ) : (
                    <section className="rvh-char-card">
                      <div className="rvh-char-card-head">
                        <span className="rvh-char-card-title">
                          <IconHeartPulse size={14} />
                          <span>{t("charPane.healthTitle")}</span>
                        </span>
                        <div className="rvh-hp-readout">
                          <strong className={`rvh-hp-num rvh-hp-num--${hpTone}`}>
                            {combatState.hp} / {combatState.maxHp}
                          </strong>
                          {combatState.tempHp > 0 && (
                            <span className="rvh-hp-temp-pill">
                              {t("charPane.tempBadge", {
                                temp: combatState.tempHp,
                              })}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="rvh-hp-bar-track">
                        <div
                          className={`rvh-hp-bar-fill rvh-hp-bar-fill--${hpTone}`}
                          style={{ width: `${hpPct}%` }}
                        />
                      </div>

                      <div className="rvh-hp-controls">
                        <input
                          type="number"
                          min={0}
                          max={999}
                          className="rvh-hp-amount-input"
                          value={hpInput}
                          aria-label={t("charPane.amountPlaceholder")}
                          onChange={(e) => setHpInput(e.target.value)}
                        />
                        <button
                          type="button"
                          className="rvh-hp-btn rvh-hp-btn--heal"
                          onClick={handleHeal}
                        >
                          {t("charPane.heal")}
                        </button>
                        <button
                          type="button"
                          className="rvh-hp-btn rvh-hp-btn--damage"
                          onClick={handleDamage}
                        >
                          {t("charPane.damage")}
                        </button>
                        <button
                          type="button"
                          className="rvh-hp-btn rvh-hp-btn--temp"
                          onClick={handleTempHp}
                        >
                          {t("charPane.temp")}
                        </button>
                      </div>

                      <div className="rvh-vital-subgrid">
                        <div className="rvh-vital-block">
                          <div className="rvh-vital-head">
                            <span>{t("charPane.hitDice")}</span>
                            <span className="rvh-vital-meta">
                              {t("charPane.hitDiceRemaining", {
                                remaining: remainingHitDice,
                                total: combatState.hitDiceTotal,
                                die: combatState.hitDieType,
                              })}
                            </span>
                          </div>
                          <div className="rvh-pip-row">
                            {Array.from(
                              { length: Math.min(combatState.hitDiceTotal, 20) },
                              (_, idx) => {
                                const isAvailable = idx < remainingHitDice;
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    className={
                                      isAvailable
                                        ? "rvh-pip rvh-pip--available"
                                        : "rvh-pip rvh-pip--used"
                                    }
                                    onClick={() => handleToggleHitDie(idx)}
                                    title={`${combatState.hitDieType} #${idx + 1}`}
                                  />
                                );
                              }
                            )}
                          </div>
                        </div>

                        <div className="rvh-vital-block">
                          <div className="rvh-vital-head">
                            <span>{t("charPane.deathSaves")}</span>
                          </div>
                          <div className="rvh-death-saves-rows">
                            <div className="rvh-death-row">
                              <span className="rvh-death-label">
                                {t("charPane.deathSuccesses")}
                              </span>
                              <div className="rvh-pip-row">
                                {[0, 1, 2].map((idx) => (
                                  <button
                                    key={`s-${idx}`}
                                    type="button"
                                    className={
                                      idx < combatState.deathSuccesses
                                        ? "rvh-death-dot rvh-death-dot--success"
                                        : "rvh-death-dot"
                                    }
                                    onClick={() =>
                                      handleToggleDeathSave("success", idx)
                                    }
                                    aria-label={`${t("charPane.deathSuccesses")} ${idx + 1}`}
                                  />
                                ))}
                              </div>
                            </div>

                            <div className="rvh-death-row">
                              <span className="rvh-death-label">
                                {t("charPane.deathFailures")}
                              </span>
                              <div className="rvh-pip-row">
                                {[0, 1, 2].map((idx) => (
                                  <button
                                    key={`f-${idx}`}
                                    type="button"
                                    className={
                                      idx < combatState.deathFailures
                                        ? "rvh-death-dot rvh-death-dot--failure"
                                        : "rvh-death-dot"
                                    }
                                    onClick={() =>
                                      handleToggleDeathSave("failure", idx)
                                    }
                                    aria-label={`${t("charPane.deathFailures")} ${idx + 1}`}
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="rvh-rest-row">
                        <button
                          type="button"
                          className="rvh-btn rvh-btn--secondary rvh-btn--sm rvh-rest-btn"
                          onClick={handleShortRest}
                        >
                          <IconSun size={13} />
                          <span>{t("charPane.shortRest")}</span>
                        </button>
                        <button
                          type="button"
                          className="rvh-btn rvh-btn--primary rvh-btn--sm rvh-rest-btn"
                          onClick={handleLongRest}
                        >
                          <IconMoon size={13} />
                          <span>{t("charPane.longRest")}</span>
                        </button>
                      </div>
                    </section>
                  )}

                  {/* 2. Equipped Gear (Live-Synced with Mochila.md + 3-Layer Inventory) */}
                  <section className="rvh-char-card rvh-quick-equipped-card">
                    <div className="rvh-char-card-head">
                      <span className="rvh-char-card-title">
                        <IconSword size={14} />
                        <span>{t("charPane.equippedTitle")}</span>
                        {equippedItems.length > 0 && (
                          <span className="rvh-quick-count-pill">
                            {equippedItems.length}
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        className="rvh-btn rvh-btn--ghost rvh-btn--xs"
                        onClick={() => host.openBackpackModal(selectedPc.path)}
                      >
                        <IconBackpack size={12} />
                        <span>{t("charPane.openBackpack")}</span>
                      </button>
                    </div>

                    {equippedItems.length === 0 ? (
                      <p className="rvh-muted-copy rvh-char-empty-hint">
                        {t("charPane.equippedEmpty")}
                      </p>
                    ) : (
                      <div className="rvh-quick-eq-list">
                        {equippedItems.map((item) => {
                          const mediaSrc = item.image
                            ? resolveImageSrc(
                                item.image,
                                item.notePath ?? selectedPc.path
                              )
                            : undefined;
                          const isVideo =
                            Boolean(mediaSrc) && isVideoMediaRef(item.image);
                          const isExpanded = expandedItemId === item.id;
                          const weaponStats = resolveWeaponCombatStats(
                            item,
                            sheetCombatProfile
                          );
                          const breakdownText = weaponStats
                            ? buildWeaponBreakdownText(
                                weaponStats,
                                lang === "pt-BR"
                              )
                            : "";
                          const hasExpandable = Boolean(
                            weaponStats ||
                              item.description ||
                              item.flavor ||
                              item.notePath
                          );
                          const chargesRemaining =
                            item.chargesMax !== undefined
                              ? Math.max(
                                  0,
                                  item.chargesMax - (item.chargesUsed ?? 0)
                                )
                              : undefined;
                          const hitKey = `eq-hit-${item.id}`;
                          const dmgKey = `eq-dmg-${item.id}`;
                          const critKey = `eq-crit-${item.id}`;
                          return (
                            <div
                              key={item.id}
                              className={
                                isExpanded
                                  ? "rvh-quick-eq-item rvh-quick-eq-item--expanded"
                                  : "rvh-quick-eq-item"
                              }
                            >
                              <div className="rvh-quick-eq-row">
                                <button
                                  type="button"
                                  className="rvh-quick-eq-main"
                                  onClick={() => {
                                    if (hasExpandable) {
                                      setExpandedItemId((prev) =>
                                        prev === item.id ? null : item.id
                                      );
                                    } else {
                                      host.openBackpackModal(selectedPc.path);
                                    }
                                  }}
                                >
                                  <span
                                    className={`rvh-quick-eq-thumb rvh-quick-eq-thumb--${item.rarity}`}
                                  >
                                    {mediaSrc ? (
                                      isVideo ? (
                                        <video
                                          src={mediaSrc}
                                          autoPlay
                                          loop
                                          muted
                                          playsInline
                                        />
                                      ) : (
                                        <img src={mediaSrc} alt={item.name} />
                                      )
                                    ) : (
                                      renderEquippedCategoryIcon(item.category)
                                    )}
                                  </span>

                                  <span className="rvh-quick-eq-info">
                                    <span className="rvh-quick-eq-name-line">
                                      <strong>{item.name}</strong>
                                      {item.quantity > 1 && (
                                        <span className="rvh-quick-eq-qty">
                                          ×{item.quantity}
                                        </span>
                                      )}
                                      {item.attuned && (
                                        <span
                                          className="rvh-quick-eq-attuned"
                                          title={t("charPane.attunedShort")}
                                        >
                                          <IconDiamond size={10} />
                                        </span>
                                      )}
                                    </span>
                                    {item.slot && (
                                      <span className="rvh-quick-eq-slot">
                                        {item.slot}
                                      </span>
                                    )}
                                  </span>
                                </button>

                                <div className="rvh-quick-eq-badges">
                                  {chargesRemaining !== undefined &&
                                    item.chargesMax !== undefined &&
                                    item.chargesMax > 0 && (
                                      <span className="rvh-quick-eq-charges">
                                        {chargesRemaining}/{item.chargesMax}
                                      </span>
                                    )}

                                  {weaponStats ? (
                                    <>
                                      {weaponStats.attackBonusText &&
                                        weaponStats.rollAttack && (
                                          <button
                                            type="button"
                                            className={
                                              copiedRollKey === hitKey
                                                ? "rvh-roll-pill rvh-roll-pill--hit rvh-roll-pill--copied"
                                                : "rvh-roll-pill rvh-roll-pill--hit"
                                            }
                                            onClick={() =>
                                              copyRollFormula(
                                                weaponStats.rollAttack!,
                                                hitKey
                                              )
                                            }
                                            title={t(
                                              "combat.roll.copyAttackTitle",
                                              {
                                                cmd: weaponStats.rollAttack,
                                              }
                                            )}
                                            aria-label={t(
                                              "combat.roll.copyAttackTitle",
                                              {
                                                cmd: weaponStats.rollAttack,
                                              }
                                            )}
                                          >
                                            {copiedRollKey === hitKey ? (
                                              <IconCheck size={11} />
                                            ) : (
                                              <span>
                                                {weaponStats.attackBonusText}
                                              </span>
                                            )}
                                          </button>
                                        )}
                                      {weaponStats.damageFormula &&
                                        weaponStats.rollDamage && (
                                          <button
                                            type="button"
                                            className={
                                              copiedRollKey === dmgKey
                                                ? "rvh-roll-pill rvh-roll-pill--dmg rvh-roll-pill--copied"
                                                : "rvh-roll-pill rvh-roll-pill--dmg"
                                            }
                                            onClick={() =>
                                              copyRollFormula(
                                                weaponStats.rollDamage!,
                                                dmgKey
                                              )
                                            }
                                            title={t(
                                              "combat.roll.copyDamageTitle",
                                              {
                                                cmd: weaponStats.rollDamage,
                                              }
                                            )}
                                            aria-label={t(
                                              "combat.roll.copyDamageTitle",
                                              {
                                                cmd: weaponStats.rollDamage,
                                              }
                                            )}
                                          >
                                            {copiedRollKey === dmgKey ? (
                                              <IconCheck size={11} />
                                            ) : (
                                              <span>
                                                {weaponStats.damageFormula}
                                              </span>
                                            )}
                                          </button>
                                        )}
                                    </>
                                  ) : (
                                    item.stat && (
                                      <span className="rvh-quick-eq-stat">
                                        {item.stat}
                                      </span>
                                    )
                                  )}
                                </div>
                              </div>

                              {isExpanded && hasExpandable && (
                                <div className="rvh-quick-eq-detail">
                                  {weaponStats && (
                                    <div className="rvh-quick-weapon-meta">
                                      {breakdownText && (
                                        <span className="rvh-quick-weapon-breakdown">
                                          {breakdownText}
                                        </span>
                                      )}
                                      <div className="rvh-quick-weapon-copies">
                                        {weaponStats.rollAttack && (
                                          <button
                                            type="button"
                                            className="rvh-roll-copy-btn"
                                            onClick={() =>
                                              copyRollFormula(
                                                weaponStats.rollAttack!,
                                                hitKey
                                              )
                                            }
                                          >
                                            <IconCopy size={11} />
                                            <span>
                                              {t("combat.roll.hit")}{" "}
                                              <code>
                                                {weaponStats.rollAttack}
                                              </code>
                                            </span>
                                          </button>
                                        )}
                                        {weaponStats.rollDamage && (
                                          <button
                                            type="button"
                                            className="rvh-roll-copy-btn"
                                            onClick={() =>
                                              copyRollFormula(
                                                weaponStats.rollDamage!,
                                                dmgKey
                                              )
                                            }
                                          >
                                            <IconCopy size={11} />
                                            <span>
                                              {t("combat.roll.damage")}{" "}
                                              <code>
                                                {weaponStats.rollDamage}
                                              </code>
                                            </span>
                                          </button>
                                        )}
                                        {weaponStats.rollCrit && (
                                          <button
                                            type="button"
                                            className="rvh-roll-copy-btn"
                                            onClick={() =>
                                              copyRollFormula(
                                                weaponStats.rollCrit!,
                                                critKey
                                              )
                                            }
                                          >
                                            <IconCopy size={11} />
                                            <span>
                                              {t("combat.roll.crit")}{" "}
                                              <code>
                                                {weaponStats.rollCrit}
                                              </code>
                                            </span>
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                  {item.description && (
                                    <p className="rvh-quick-eq-desc">
                                      {item.description}
                                    </p>
                                  )}
                                  {item.flavor && (
                                    <p className="rvh-quick-eq-notes">
                                      {item.flavor}
                                    </p>
                                  )}
                                  {item.notePath && (
                                    <button
                                      type="button"
                                      className="rvh-btn rvh-btn--ghost rvh-btn--xs"
                                      onClick={() =>
                                        void openNote(item.notePath!)
                                      }
                                    >
                                      <IconExternalLink size={11} />
                                      <span>{t("action.openNote")}</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* 3. Spell Slots (Live-Synced with Ficha.md) */}
                  {hasSyncedSpellSlots && selectedPc.sheetNotePath && (
                    <section className="rvh-char-card rvh-char-card--synced">
                      <div className="rvh-char-card-head">
                        <span className="rvh-char-card-title">
                          <IconSparkles size={14} />
                          <span>{t("charPane.spellSlotsTitle")}</span>
                        </span>
                        {(sheetKpis.spellAttack ||
                          sheetKpis.spellsPrepared !== undefined) && (
                          <div className="rvh-quick-spell-meta">
                            {sheetKpis.spellAttack &&
                              (() => {
                                const atkNum = parseSignedBonus(
                                  sheetKpis.spellAttack
                                );
                                const atkCmd =
                                  atkNum !== undefined
                                    ? buildD20RollFormula(atkNum)
                                    : undefined;
                                if (!atkCmd) {
                                  return (
                                    <span className="rvh-quick-meta-pill">
                                      {t("charPane.spellAttackShort", {
                                        val: sheetKpis.spellAttack,
                                      })}
                                    </span>
                                  );
                                }
                                const copied = copiedRollKey === "spell-atk";
                                return (
                                  <button
                                    type="button"
                                    className={
                                      copied
                                        ? "rvh-quick-meta-pill rvh-quick-meta-pill--btn rvh-quick-meta-pill--copied"
                                        : "rvh-quick-meta-pill rvh-quick-meta-pill--btn"
                                    }
                                    onClick={() =>
                                      copyRollFormula(atkCmd, "spell-atk")
                                    }
                                    title={t("combat.roll.copySpellAtkTitle", {
                                      cmd: atkCmd,
                                    })}
                                    aria-label={t(
                                      "combat.roll.copySpellAtkTitle",
                                      { cmd: atkCmd }
                                    )}
                                  >
                                    {copied
                                      ? "✓"
                                      : t("charPane.spellAttackShort", {
                                          val: sheetKpis.spellAttack,
                                        })}
                                  </button>
                                );
                              })()}
                            {sheetKpis.spellsPrepared !== undefined && (
                              <span className="rvh-quick-meta-pill">
                                {t("charPane.spellsPreparedShort", {
                                  val: sheetKpis.spellsPrepared,
                                })}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <SyncedTtrpgBlocks
                        app={app}
                        sheetPath={selectedPc.sheetNotePath}
                        markdown={quickSections.spellSlotsMarkdown}
                        syncNonce={stateSyncNonce}
                        onLocalInteraction={handleTtrpgInteraction}
                        className="rvh-quick-consumables"
                      />
                    </section>
                  )}

                  {/* 4. Ability Charges & Resources (Live-Synced with Ficha.md or Native Fallback) */}
                  {hasSyncedCharges && selectedPc.sheetNotePath ? (
                    <section className="rvh-char-card rvh-char-card--synced">
                      <div className="rvh-char-card-head">
                        <span className="rvh-char-card-title">
                          <IconZap size={14} />
                          <span>{t("charPane.chargesTitle")}</span>
                        </span>
                      </div>
                      <SyncedTtrpgBlocks
                        app={app}
                        sheetPath={selectedPc.sheetNotePath}
                        markdown={quickSections.chargesMarkdown}
                        syncNonce={stateSyncNonce}
                        onLocalInteraction={handleTtrpgInteraction}
                        className="rvh-quick-consumables"
                      />
                    </section>
                  ) : (
                    <section className="rvh-char-card">
                      <div className="rvh-char-card-head">
                        <span className="rvh-char-card-title">
                          <IconZap size={14} />
                          <span>{t("charPane.trackersTitle")}</span>
                        </span>
                        <button
                          type="button"
                          className="rvh-btn rvh-btn--ghost rvh-btn--xs"
                          onClick={() => setAddingTracker((prev) => !prev)}
                        >
                          <IconPlus size={12} />
                          <span>{t("charPane.addTracker")}</span>
                        </button>
                      </div>

                      {addingTracker && (
                        <form
                          className="rvh-add-tracker-form"
                          onSubmit={handleAddTrackerSubmit}
                        >
                          <input
                            type="text"
                            value={newTrackerLabel}
                            placeholder={t("charPane.trackerNamePlaceholder")}
                            onChange={(e) => setNewTrackerLabel(e.target.value)}
                            autoFocus
                          />
                          <div className="rvh-add-tracker-row">
                            <input
                              type="number"
                              min={1}
                              max={999}
                              value={newTrackerMax}
                              aria-label={t("charPane.trackerMax")}
                              onChange={(e) => setNewTrackerMax(e.target.value)}
                            />
                            <select
                              value={newTrackerReset}
                              aria-label={t("charPane.trackerReset")}
                              onChange={(e) =>
                                setNewTrackerReset(
                                  e.target.value as ResourceResetMode
                                )
                              }
                            >
                              <option value="short">
                                {t("charPane.reset.short")}
                              </option>
                              <option value="long">
                                {t("charPane.reset.long")}
                              </option>
                              <option value="manual">
                                {t("charPane.reset.manual")}
                              </option>
                            </select>
                            <button
                              type="submit"
                              className="rvh-btn rvh-btn--primary rvh-btn--xs"
                            >
                              {t("action.save")}
                            </button>
                          </div>
                        </form>
                      )}

                      {trackers.length === 0 ? (
                        <p className="rvh-muted-copy rvh-char-empty-hint">
                          {t("charPane.trackersEmpty")}
                        </p>
                      ) : (
                        <div className="rvh-tracker-list">
                          {trackers.map((tr) => {
                            const pct =
                              tr.max > 0 ? (tr.current / tr.max) * 100 : 0;
                            const usePips = tr.max <= 10;
                            return (
                              <div key={tr.id} className="rvh-tracker-item">
                                <div className="rvh-tracker-top">
                                  <div className="rvh-tracker-label-group">
                                    <span className="rvh-tracker-name">
                                      {tr.label}
                                    </span>
                                    <span
                                      className={`rvh-reset-tag rvh-reset-tag--${tr.resetOn}`}
                                    >
                                      {t(`charPane.reset.${tr.resetOn}`)}
                                    </span>
                                  </div>
                                  <div className="rvh-tracker-right">
                                    <span className="rvh-tracker-count">
                                      {tr.current}/{tr.max}
                                    </span>
                                    <button
                                      type="button"
                                      className="rvh-tracker-del"
                                      onClick={() => handleRemoveTracker(tr.id)}
                                      title={t("action.delete")}
                                      aria-label={t("action.delete")}
                                    >
                                      <IconTrash size={11} />
                                    </button>
                                  </div>
                                </div>

                                {usePips ? (
                                  <div className="rvh-tracker-pips-row">
                                    <div className="rvh-pip-row">
                                      {Array.from({ length: tr.max }, (_, idx) => (
                                        <button
                                          key={idx}
                                          type="button"
                                          className={
                                            idx < tr.current
                                              ? "rvh-charge-pip rvh-charge-pip--filled"
                                              : "rvh-charge-pip"
                                          }
                                          onClick={() => handlePipClick(tr, idx)}
                                          aria-label={`${tr.label} ${idx + 1}`}
                                        />
                                      ))}
                                    </div>
                                    <div className="rvh-tracker-steppers">
                                      <button
                                        type="button"
                                        className="rvh-step-btn"
                                        disabled={tr.current <= 0}
                                        onClick={() =>
                                          handleAdjustTracker(tr.id, -1)
                                        }
                                        aria-label="-1"
                                      >
                                        <IconMinus size={11} />
                                      </button>
                                      <button
                                        type="button"
                                        className="rvh-step-btn"
                                        disabled={tr.current >= tr.max}
                                        onClick={() =>
                                          handleAdjustTracker(tr.id, 1)
                                        }
                                        aria-label="+1"
                                      >
                                        <IconPlus size={11} />
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="rvh-tracker-bar-row">
                                    <div className="rvh-tracker-bar-track">
                                      <div
                                        className="rvh-tracker-bar-fill"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                    <div className="rvh-tracker-steppers">
                                      <button
                                        type="button"
                                        className="rvh-step-btn"
                                        disabled={tr.current <= 0}
                                        onClick={() =>
                                          handleAdjustTracker(tr.id, -5)
                                        }
                                      >
                                        -5
                                      </button>
                                      <button
                                        type="button"
                                        className="rvh-step-btn"
                                        disabled={tr.current <= 0}
                                        onClick={() =>
                                          handleAdjustTracker(tr.id, -1)
                                        }
                                        aria-label="-1"
                                      >
                                        <IconMinus size={11} />
                                      </button>
                                      <button
                                        type="button"
                                        className="rvh-step-btn"
                                        disabled={tr.current >= tr.max}
                                        onClick={() =>
                                          handleAdjustTracker(tr.id, 1)
                                        }
                                        aria-label="+1"
                                      >
                                        <IconPlus size={11} />
                                      </button>
                                      <button
                                        type="button"
                                        className="rvh-step-btn"
                                        disabled={tr.current >= tr.max}
                                        onClick={() =>
                                          handleAdjustTracker(tr.id, 5)
                                        }
                                      >
                                        +5
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Quick Footer Button to Open Full Sheet */}
                  {selectedPc.sheetNotePath ? (
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--secondary rvh-btn--full"
                      onClick={() =>
                        void host.activateSheetsView(selectedPc.path)
                      }
                    >
                      <IconShield size={14} />
                      <span>{t("charPane.openFullSheet")}</span>
                    </button>
                  ) : hasSheet5e ? (
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--secondary rvh-btn--full"
                      onClick={() => void openNote(selectedPc.path)}
                    >
                      <IconFlame size={14} />
                      <span>{t("action.openSheet5e")}</span>
                    </button>
                  ) : null}
                </>
              )}

              {(activeTab === "reminders" || activeTab === "quotes") && (
                <section className="rvh-char-card rvh-char-satellite-card">
                  {activeSatelliteNote ? (
                    <>
                      <div className="rvh-char-card-head">
                        <span className="rvh-char-card-title">
                          {activeTab === "reminders" ? (
                            <IconCheck size={14} />
                          ) : (
                            <IconQuote size={14} />
                          )}
                          <span>{activeSatelliteNote.title}</span>
                        </span>
                        <button
                          type="button"
                          className="rvh-icon-btn rvh-icon-btn--sm"
                          onClick={() => void openNote(activeSatelliteNote.path)}
                          title={t("action.openNote")}
                          aria-label={t("action.openNote")}
                        >
                          <IconExternalLink size={12} />
                        </button>
                      </div>
                      {loadingSatellite ? (
                        <p className="rvh-muted-copy">
                          {t("party.loadingSatellite")}
                        </p>
                      ) : satelliteContent ? (
                        <MarkdownBody
                          markdown={satelliteContent}
                          sourcePath={activeSatelliteNote.path}
                          className="rvh-char-pane-md"
                        />
                      ) : (
                        <p className="rvh-muted-copy">{t("modal.emptyBody")}</p>
                      )}
                    </>
                  ) : (
                    <p className="rvh-muted-copy rvh-char-empty-hint">
                      {t("charPane.noSatellite", {
                        kind:
                          activeTab === "reminders"
                            ? t("charPane.tabReminders")
                            : t("charPane.tabQuotes"),
                      })}
                    </p>
                  )}
                </section>
              )}

              {activeTab === "dossier" && (
                <section className="rvh-char-card rvh-char-satellite-card">
                  <div className="rvh-char-card-head">
                    <span className="rvh-char-card-title">
                      <IconFileText size={14} />
                      <span>{t("charPane.tabDossier")}</span>
                    </span>
                    <button
                      type="button"
                      className="rvh-icon-btn rvh-icon-btn--sm"
                      onClick={() => void openNote(selectedPc.path)}
                      title={t("action.openNote")}
                      aria-label={t("action.openNote")}
                    >
                      <IconExternalLink size={12} />
                    </button>
                  </div>
                  {selectedPc.rawBody.trim() ? (
                    <MarkdownBody
                      markdown={selectedPc.rawBody}
                      sourcePath={selectedPc.path}
                      className="rvh-char-pane-md"
                    />
                  ) : (
                    <p className="rvh-muted-copy">{t("modal.emptyBody")}</p>
                  )}
                </section>
              )}
            </div>
          </div>
        )}

        {lightboxOpen && selectedPc && portraitUrls.length > 0 && (
          <Lightbox
            images={portraitUrls}
            activeIndex={portraitIdx}
            title={selectedPc.title}
            onChangeIndex={setPortraitIdx}
            onClose={() => setLightboxOpen(false)}
          />
        )}
      </div>
    </HubProvider>
  );
};

export class CharacterPaneView extends ItemView {
  private readonly host: CharacterPaneHost;
  private root: Root | null = null;
  private unsubscribe: (() => void) | null = null;
  private requestedPcPath?: string;

  constructor(leaf: WorkspaceLeaf, host: CharacterPaneHost) {
    super(leaf);
    this.host = host;
  }

  getViewType(): string {
    return CHARACTER_PANE_VIEW_TYPE;
  }

  getDisplayText(): string {
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    const lang = resolveLanguage(this.host.settings.language, locale);
    return translate(lang, "charPane.title");
  }

  getIcon(): string {
    return "swords";
  }

  selectCharacter(pcPath: string): void {
    this.requestedPcPath = pcPath;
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
    const locale = typeof getLanguage === "function" ? getLanguage() : "pt-BR";
    this.root.render(
      <CharacterPaneApp
        app={this.app}
        host={this.host}
        index={this.host.index}
        settings={this.host.settings}
        obsidianLocale={locale}
        requestedPcPath={this.requestedPcPath}
      />
    );
  }
}
