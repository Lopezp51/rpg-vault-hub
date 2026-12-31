import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Notice, type TFile } from "obsidian";
import {
  applyCurrencyDelta,
  applyCurrencySpend,
  computeCarryLoad,
  computeContainerWeight,
  computeCurrencyTotalInPo,
  convertBackpackWeightUnit,
  countAttunedItems,
  filterAndSortInventoryItems,
  isVideoMediaRef,
  normalizeItemCategory,
  normalizeItemRarity,
  optimizeCurrencyChange,
  resolveBackpackItems,
  resolveItemWeightInUnit,
  type InventoryCategoryFilter,
  type InventorySortBy,
} from "../data/inventory";
import { slugify } from "../data/schema";
import type {
  BackpackItemEntry,
  CampaignRecord,
  CharacterBackpackState,
  CurrencyPouch,
  InventoryContainer,
  InventoryItemCategory,
  ItemRarity,
  ItemRecord,
  PcRecord,
  ResolvedInventoryItem,
  WeightUnit,
} from "../data/types";
import {
  createVaultItemNoteFromBackpack,
  loadCharacterBackpack,
  saveCharacterBackpack,
} from "../services/inventoryService";
import {
  extractSheetCombatProfile,
  resolveWeaponCombatStats,
  type SheetCombatProfile,
} from "../data/weaponCombat";
import { useHub } from "./HubContext";
import {
  IconArmor,
  IconArrowLeftRight,
  IconBackpack,
  IconBookOpen,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconCopy,
  IconCrown,
  IconDiamond,
  IconEdit,
  IconExternalLink,
  IconFlask,
  IconGem,
  IconGrid,
  IconKey,
  IconList,
  IconMinus,
  IconMoreHorizontal,
  IconPackage,
  IconPlus,
  IconScroll,
  IconSearch,
  IconShield,
  IconSort,
  IconSparkles,
  IconSword,
  IconTrash,
  IconZap,
} from "./icons";

interface BackpackModalProps {
  pc: PcRecord;
  campaign?: CampaignRecord;
  embedded?: boolean;
  onClose: () => void;
}

const CategoryIcon: React.FC<{
  category: InventoryItemCategory;
  size?: number;
}> = ({ category, size = 18 }) => {
  switch (category) {
    case "weapon":
      return <IconSword size={size} />;
    case "shield":
      return <IconShield size={size} />;
    case "armor":
      return <IconArmor size={size} />;
    case "consumable":
      return <IconFlask size={size} />;
    case "magic":
      return <IconSparkles size={size} />;
    case "treasure":
      return <IconGem size={size} />;
    case "quest":
      return <IconKey size={size} />;
    case "gear":
    default:
      return <IconPackage size={size} />;
  }
};

/**
 * Renders item artwork across static images, animated GIFs (`<img>`), and
 * looping `.mp4`/`.webm` clips (`<video>`), gracefully falling back to a crisp SVG icon.
 */
const ItemMedia: React.FC<{
  src?: string;
  alt: string;
  category: InventoryItemCategory;
  iconSize?: number;
  className?: string;
}> = ({ src, alt, category, iconSize = 20, className }) => {
  if (!src) {
    return (
      <span className={className ? `rvh-bp-item-icon ${className}` : "rvh-bp-item-icon"}>
        <CategoryIcon category={category} size={iconSize} />
      </span>
    );
  }
  if (isVideoMediaRef(src)) {
    return (
      <video
        key={src}
        src={src}
        className={className ? `rvh-bp-item-media ${className}` : "rvh-bp-item-media"}
        preload="auto"
        autoPlay
        loop
        muted
        playsInline
      />
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      className={className ? `rvh-bp-item-media ${className}` : "rvh-bp-item-media"}
    />
  );
};

interface ItemDraftForm {
  id?: string;
  ref?: string;
  scope: "quick" | "compendium" | "campaign";
  name: string;
  category: InventoryItemCategory;
  rarity: ItemRarity;
  quantity: string;
  weight: string;
  value: string;
  stat: string;
  attackBonus: string;
  damageType: string;
  slot: string;
  requiresAttunement: boolean;
  isQuestRelic: boolean;
  chargesMax: string;
  chargesReset: "short" | "long" | "dawn" | "manual";
  image: string;
  flavor: string;
  description: string;
}

function createEmptyItemDraft(): ItemDraftForm {
  return {
    scope: "quick",
    name: "",
    category: "gear",
    rarity: "common",
    quantity: "1",
    weight: "1",
    value: "",
    stat: "",
    attackBonus: "",
    damageType: "",
    slot: "",
    requiresAttunement: false,
    isQuestRelic: false,
    chargesMax: "",
    chargesReset: "short",
    image: "",
    flavor: "",
    description: "",
  };
}

export const BackpackModal: React.FC<BackpackModalProps> = ({
  pc,
  campaign,
  embedded = false,
  onClose,
}) => {
  const { app, index, settings, lang, t, openNote, resolveImageSrc, refresh } =
    useHub();

  const [state, setState] = useState<CharacterBackpackState | null>(null);
  const [notePath, setNotePath] = useState<string>(pc.backpackNotePath ?? "");
  const [loading, setLoading] = useState<boolean>(true);
  const [activeContainerId, setActiveContainerId] = useState<string>("backpack");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [categoryFilter, setCategoryFilter] =
    useState<InventoryCategoryFilter>("all");
  const [sortBy, setSortBy] = useState<InventorySortBy>("type");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState<boolean>(false);

  // Popovers & overlays
  const [currencyOpen, setCurrencyOpen] = useState<boolean>(false);
  const [weightConfigOpen, setWeightConfigOpen] = useState<boolean>(false);
  const [moveMenuOpen, setMoveMenuOpen] = useState<boolean>(false);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState<boolean>(false);
  const [sortMenuOpen, setSortMenuOpen] = useState<boolean>(false);
  const [addContainerOpen, setAddContainerOpen] = useState<boolean>(false);

  // Currency quick transaction state
  const [txAmount, setTxAmount] = useState<string>("10");
  const [txDenom, setTxDenom] = useState<keyof CurrencyPouch>("po");

  // New container form state
  const [newContainerName, setNewContainerName] = useState<string>("");
  const [newContainerKind, setNewContainerKind] =
    useState<InventoryContainer["kind"]>("mount");
  const [newContainerCap, setNewContainerCap] = useState<string>("120");

  // Add / Edit Item modal overlay
  const [editorMode, setEditorMode] = useState<"closed" | "add" | "edit">(
    "closed"
  );
  const [editorTab, setEditorTab] = useState<"catalog" | "create">("catalog");
  const [catalogQuery, setCatalogQuery] = useState<string>("");
  const [draft, setDraft] = useState<ItemDraftForm>(createEmptyItemDraft);
  const [savingItem, setSavingItem] = useState<boolean>(false);
  const [sheetCombatProfile, setSheetCombatProfile] = useState<
    SheetCombatProfile | undefined
  >(undefined);
  const [copiedRollKey, setCopiedRollKey] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const currencyRef = useRef<HTMLDivElement | null>(null);
  const weightRef = useRef<HTMLDivElement | null>(null);
  const moveRef = useRef<HTMLDivElement | null>(null);
  const overflowRef = useRef<HTMLDivElement | null>(null);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);

  // Load character backpack state
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void loadCharacterBackpack(app, pc, settings.weightUnit).then((res) => {
      if (cancelled) return;
      setState(res.state);
      setNotePath(res.notePath);
      setActiveContainerId(res.state.containers[0]?.id ?? "backpack");
      setLoading(false);
    });

    if (pc.sheetNotePath) {
      const sheetFile = app.vault.getAbstractFileByPath(pc.sheetNotePath);
      if (sheetFile && "extension" in sheetFile) {
        const sf = sheetFile as TFile;
        const fm = app.metadataCache.getFileCache(sf)?.frontmatter as
          | Record<string, unknown>
          | undefined;
        const fmLevel =
          typeof fm?.level === "number"
            ? fm.level
            : typeof fm?.nivel === "number"
            ? fm.nivel
            : pc.level;
        void app.vault.cachedRead(sf).then((raw) => {
          if (!cancelled) {
            setSheetCombatProfile(extractSheetCombatProfile(raw, fmLevel));
          }
        });
      }
    } else {
      setSheetCombatProfile(undefined);
    }

    return () => {
      cancelled = true;
    };
  }, [app, pc, settings.weightUnit]);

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

      if (
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        void navigator.clipboard.writeText(cmd).then(markCopied).catch(() => {
          markCopied();
        });
      } else {
        markCopied();
      }
    },
    [t]
  );

  // Close popovers on outside click
  useEffect(() => {
    const onPointerDown = (evt: MouseEvent): void => {
      const target = evt.target;
      if (!(target instanceof Node)) return;
      if (currencyOpen && currencyRef.current && !currencyRef.current.contains(target)) {
        setCurrencyOpen(false);
      }
      if (weightConfigOpen && weightRef.current && !weightRef.current.contains(target)) {
        setWeightConfigOpen(false);
      }
      if (moveMenuOpen && moveRef.current && !moveRef.current.contains(target)) {
        setMoveMenuOpen(false);
      }
      if (overflowMenuOpen && overflowRef.current && !overflowRef.current.contains(target)) {
        setOverflowMenuOpen(false);
      }
      if (sortMenuOpen && sortMenuRef.current && !sortMenuRef.current.contains(target)) {
        setSortMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [currencyOpen, weightConfigOpen, moveMenuOpen, overflowMenuOpen, sortMenuOpen]);

  // Escape closes overlays before modal
  useEffect(() => {
    const onKeyDown = (evt: KeyboardEvent): void => {
      if (evt.key !== "Escape") return;
      if (editorMode !== "closed") {
        evt.stopPropagation();
        setEditorMode("closed");
      } else if (
        currencyOpen ||
        weightConfigOpen ||
        moveMenuOpen ||
        overflowMenuOpen ||
        sortMenuOpen ||
        addContainerOpen
      ) {
        evt.stopPropagation();
        setCurrencyOpen(false);
        setWeightConfigOpen(false);
        setMoveMenuOpen(false);
        setOverflowMenuOpen(false);
        setSortMenuOpen(false);
        setAddContainerOpen(false);
      } else if (mobileInspectorOpen) {
        evt.stopPropagation();
        setMobileInspectorOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    editorMode,
    currencyOpen,
    weightConfigOpen,
    moveMenuOpen,
    overflowMenuOpen,
    sortMenuOpen,
    addContainerOpen,
    mobileInspectorOpen,
  ]);

  const saveTimerRef = useRef<number | null>(null);
  const pendingStateRef = useRef<CharacterBackpackState | null>(null);

  // Flush any pending debounced backpack write immediately on unmount/close
  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const pending = pendingStateRef.current;
      if (pending) {
        pendingStateRef.current = null;
        void saveCharacterBackpack(app, pc, pending);
      }
    };
  }, [app, pc]);

  const persistState = useCallback(
    (updater: (prev: CharacterBackpackState) => CharacterBackpackState) => {
      setState((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        pendingStateRef.current = next;
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
        }
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = null;
          const toSave = pendingStateRef.current;
          pendingStateRef.current = null;
          if (!toSave) return;
          void saveCharacterBackpack(app, pc, toSave).then((savedPath) => {
            setNotePath(savedPath);
          });
        }, 280);
        return next;
      });
    },
    [app, pc]
  );

  const resolvedItems = useMemo<ResolvedInventoryItem[]>(() => {
    if (!state) return [];
    return resolveBackpackItems(state, pc, index.items);
  }, [state, pc, index.items]);

  const equippedItems = useMemo(
    () =>
      resolvedItems
        .filter((i) => i.equipped)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [resolvedItems]
  );

  const attunedItems = useMemo(
    () => resolvedItems.filter((i) => Boolean(i.attuned)),
    [resolvedItems]
  );

  // Auto-select first equipped or backpack item if nothing is selected
  useEffect(() => {
    if (resolvedItems.length === 0) {
      setSelectedItemId(null);
      return;
    }
    if (!selectedItemId || !resolvedItems.some((i) => i.id === selectedItemId)) {
      const preferred =
        equippedItems.find((i) => i.rarity !== "common" || i.image) ??
        equippedItems[0] ??
        resolvedItems[0];
      setSelectedItemId(preferred?.id ?? null);
    }
  }, [resolvedItems, equippedItems, selectedItemId]);

  const selectedItem = useMemo(
    () => resolvedItems.find((i) => i.id === selectedItemId) ?? null,
    [resolvedItems, selectedItemId]
  );

  const showingEquippedInCenter = activeContainerId === "__equipped__";

  const activeContainer = useMemo(
    () =>
      state?.containers.find((c) => c.id === activeContainerId) ??
      state?.containers[0],
    [state, activeContainerId]
  );

  const centerItems = useMemo(() => {
    return filterAndSortInventoryItems(resolvedItems, {
      containerId: showingEquippedInCenter
        ? undefined
        : activeContainer?.id ?? "backpack",
      equippedOnly: showingEquippedInCenter,
      categoryFilter,
      query: searchQuery,
      sortBy,
    });
  }, [
    resolvedItems,
    showingEquippedInCenter,
    activeContainer?.id,
    categoryFilter,
    searchQuery,
    sortBy,
  ]);

  const carryLoad = useMemo(() => {
    if (!state) {
      return { carriedWeight: 0, capacity: 60, percent: 0, status: "normal" as const };
    }
    return computeCarryLoad(resolvedItems, state.containers, state.carryCapacity);
  }, [state, resolvedItems]);

  const headerWeightInfo = useMemo(() => {
    if (!state) {
      return { label: "", percent: 0, status: "normal" as const };
    }
    if (
      activeContainer &&
      !showingEquippedInCenter &&
      !activeContainer.countsTowardCarry &&
      activeContainer.capacity
    ) {
      const w = computeContainerWeight(resolvedItems, activeContainer.id);
      const pct = Math.round((w / Math.max(1, activeContainer.capacity)) * 100);
      const status: "normal" | "heavy" | "overloaded" =
        w > activeContainer.capacity
          ? "overloaded"
          : pct > 66
          ? "heavy"
          : "normal";
      return {
        label: t("backpack.containerLoad", {
          container: activeContainer.name,
          current: w,
          max: activeContainer.capacity,
          unit: state.weightUnit,
        }),
        percent: Math.min(100, pct),
        status,
      };
    }
    return {
      label: t("backpack.carryLoad", {
        current: carryLoad.carriedWeight,
        max: carryLoad.capacity,
        unit: state.weightUnit,
      }),
      percent: Math.min(100, carryLoad.percent),
      status: carryLoad.status,
    };
  }, [state, activeContainer, showingEquippedInCenter, resolvedItems, carryLoad, t]);

  const resolveItemArt = useCallback(
    (item: ResolvedInventoryItem): string | undefined => {
      if (!item.image) return undefined;
      return resolveImageSrc(item.image, item.notePath ?? notePath ?? pc.path);
    },
    [resolveImageSrc, notePath, pc.path]
  );

  // Materialize an auto-linked campaign item into `state.items` before mutating its overrides
  const mutateItem = useCallback(
    (
      item: ResolvedInventoryItem,
      mutator: (entry: BackpackItemEntry) => BackpackItemEntry | null
    ) => {
      persistState((prev) => {
        const idx = prev.items.findIndex(
          (e) => e.id === item.id || (item.ref && e.ref === item.ref)
        );
        const baseEntry: BackpackItemEntry =
          idx >= 0
            ? prev.items[idx]
            : {
                id: item.id,
                ref: item.ref,
                name: item.name,
                category: item.category,
                rarity: item.rarity,
                quantity: item.quantity,
                weight: item.weight,
                value: item.value,
                stat: item.stat,
                slot: item.slot,
                equipped: item.equipped,
                requiresAttunement: item.requiresAttunement,
                attuned: item.attuned,
                isQuestRelic: item.isQuestRelic,
                chargesMax: item.chargesMax,
                chargesUsed: item.chargesUsed,
                chargesReset: item.chargesReset,
                containerId: item.containerId,
                image: item.image,
                flavor: item.flavor,
                description: item.description,
              };
        const updated = mutator(baseEntry);
        const nextItems = [...prev.items];
        if (updated === null) {
          if (idx >= 0) nextItems.splice(idx, 1);
        } else if (idx >= 0) {
          nextItems[idx] = updated;
        } else {
          nextItems.push(updated);
        }
        return { ...prev, items: nextItems };
      });
    },
    [persistState]
  );

  const handleToggleEquip = useCallback(
    (item: ResolvedInventoryItem) => {
      mutateItem(item, (entry) => ({
        ...entry,
        equipped: !entry.equipped,
        attuned: !entry.equipped ? entry.attuned : entry.attuned,
      }));
    },
    [mutateItem]
  );

  const handleToggleAttune = useCallback(
    (item: ResolvedInventoryItem) => {
      if (!state) return;
      const currentlyAttuned = Boolean(item.attuned);
      if (!currentlyAttuned) {
        const currentCount = countAttunedItems(resolvedItems);
        if (currentCount >= state.attunementMax) {
          new Notice(
            t("backpack.attunementFull", { max: state.attunementMax })
          );
          return;
        }
      }
      mutateItem(item, (entry) => ({
        ...entry,
        requiresAttunement: true,
        attuned: !currentlyAttuned,
      }));
    },
    [state, resolvedItems, mutateItem, t]
  );

  const handleAdjustQuantity = useCallback(
    (item: ResolvedInventoryItem, delta: number, isConsumeAction = false) => {
      const nextQty = item.quantity + delta;
      if (nextQty <= 0) {
        mutateItem(item, () => null);
        if (isConsumeAction) {
          new Notice(t("backpack.consumedLastNotice", { name: item.name }));
        }
        return;
      }
      mutateItem(item, (entry) => ({ ...entry, quantity: nextQty }));
      if (isConsumeAction && delta < 0) {
        new Notice(t("backpack.usedNotice", { name: item.name }));
      }
    },
    [mutateItem, t]
  );

  const handleToggleChargePip = useCallback(
    (item: ResolvedInventoryItem, pipIndex: number) => {
      const max = item.chargesMax ?? 0;
      if (max <= 0) return;
      const used = item.chargesUsed ?? 0;
      const remaining = max - used;
      // Clicking a lit pip spends down to pipIndex; clicking an empty pip restores up to pipIndex + 1
      const nextRemaining = pipIndex < remaining ? pipIndex : pipIndex + 1;
      const nextUsed = Math.max(0, Math.min(max, max - nextRemaining));
      mutateItem(item, (entry) => ({ ...entry, chargesUsed: nextUsed }));
    },
    [mutateItem]
  );

  const handleMoveToContainer = useCallback(
    (item: ResolvedInventoryItem, targetContainerId: string) => {
      const targetCont = state?.containers.find((c) => c.id === targetContainerId);
      mutateItem(item, (entry) => ({
        ...entry,
        equipped: false,
        containerId: targetContainerId,
      }));
      setMoveMenuOpen(false);
      if (targetCont) {
        new Notice(
          t("backpack.movedNotice", {
            name: item.name,
            container: targetCont.name,
          })
        );
      }
    },
    [state, mutateItem, t]
  );

  const handleDuplicateItem = useCallback(
    (item: ResolvedInventoryItem) => {
      const copyId = `${slugify(item.name)}-${Date.now().toString(36)}`;
      persistState((prev) => ({
        ...prev,
        items: [
          ...prev.items,
          {
            id: copyId,
            ref: item.ref,
            name: item.name,
            category: item.category,
            rarity: item.rarity,
            quantity: 1,
            weight: item.weight,
            value: item.value,
            stat: item.stat,
            slot: item.slot,
            equipped: false,
            requiresAttunement: item.requiresAttunement,
            attuned: false,
            isQuestRelic: item.isQuestRelic,
            chargesMax: item.chargesMax,
            chargesUsed: item.chargesMax ? 0 : undefined,
            chargesReset: item.chargesReset,
            containerId: item.containerId,
            image: item.image,
            flavor: item.flavor,
            description: item.description,
          },
        ],
      }));
      setSelectedItemId(copyId);
      setOverflowMenuOpen(false);
    },
    [persistState]
  );

  const handleRemoveItem = useCallback(
    (item: ResolvedInventoryItem) => {
      mutateItem(item, () => null);
      setOverflowMenuOpen(false);
      setMobileInspectorOpen(false);
    },
    [mutateItem]
  );

  const handleDoubleClickItem = useCallback(
    (item: ResolvedInventoryItem) => {
      if (item.category === "consumable") {
        handleAdjustQuantity(item, -1, true);
      } else {
        handleToggleEquip(item);
      }
    },
    [handleAdjustQuantity, handleToggleEquip]
  );

  const handleCurrencyDelta = useCallback(
    (denom: keyof CurrencyPouch, delta: number) => {
      persistState((prev) => ({
        ...prev,
        currency: applyCurrencyDelta(prev.currency, { [denom]: delta }),
      }));
    },
    [persistState]
  );

  const handleCurrencyDirectSet = useCallback(
    (denom: keyof CurrencyPouch, raw: string) => {
      const parsed = Math.max(0, Number.parseInt(raw, 10) || 0);
      persistState((prev) => ({
        ...prev,
        currency: { ...prev.currency, [denom]: parsed },
      }));
    },
    [persistState]
  );

  const handleCurrencyQuickTx = useCallback(
    (mode: "add" | "spend") => {
      if (!state) return;
      const amt = Math.max(0, Number.parseInt(txAmount, 10) || 0);
      if (amt <= 0) return;
      if (mode === "add") {
        persistState((prev) => ({
          ...prev,
          currency: applyCurrencyDelta(prev.currency, { [txDenom]: amt }),
        }));
      } else {
        const next = applyCurrencySpend(state.currency, { [txDenom]: amt });
        if (!next) {
          new Notice(t("backpack.currency.insufficient"));
          return;
        }
        persistState((prev) => ({ ...prev, currency: next }));
      }
    },
    [state, txAmount, txDenom, persistState, t]
  );

  const handleOptimizeCurrency = useCallback(() => {
    persistState((prev) => ({
      ...prev,
      currency: optimizeCurrencyChange(prev.currency),
    }));
  }, [persistState]);

  const handleAddContainer = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const name = newContainerName.trim();
      if (!name) return;
      const id = `${newContainerKind}-${slugify(name)}-${Date.now().toString(36).slice(-3)}`;
      const parsedCap = Number.parseFloat(newContainerCap);
      const container: InventoryContainer = {
        id,
        name,
        kind: newContainerKind,
        capacity: Number.isFinite(parsedCap) && parsedCap > 0 ? parsedCap : undefined,
        countsTowardCarry: newContainerKind === "backpack",
      };
      persistState((prev) => ({
        ...prev,
        containers: [...prev.containers, container],
      }));
      setActiveContainerId(id);
      setNewContainerName("");
      setAddContainerOpen(false);
    },
    [newContainerName, newContainerKind, newContainerCap, persistState]
  );

  // Catalog items available for 1-click add (Global Compendium + Current Campaign)
  const catalogItems = useMemo<ItemRecord[]>(() => {
    const q = catalogQuery.trim().toLowerCase();
    return index.items
      .filter((it) => {
        const inScope =
          Boolean(it.isGlobal) ||
          !it.campaignSlug ||
          (pc.campaignSlug && it.campaignSlug === pc.campaignSlug);
        if (!inScope) return false;
        if (!q) return true;
        return [it.title, it.category, it.rarity, it.bodyExcerpt]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        const aGlob = a.isGlobal || !a.campaignSlug ? 0 : 1;
        const bGlob = b.isGlobal || !b.campaignSlug ? 0 : 1;
        if (aGlob !== bGlob) return aGlob - bGlob;
        return a.title.localeCompare(b.title);
      });
  }, [index.items, pc.campaignSlug, catalogQuery]);

  const handleAddFromCatalog = useCallback(
    (rec: ItemRecord) => {
      const targetContId = showingEquippedInCenter
        ? "backpack"
        : activeContainer?.id ?? "backpack";
      const newId = `${slugify(rec.title)}-${Date.now().toString(36)}`;
      const targetUnit = state?.weightUnit ?? settings.weightUnit;
      const convertedWeight = resolveItemWeightInUnit(
        rec.weight,
        rec.weightUnit,
        targetUnit
      );
      const entry: BackpackItemEntry = {
        id: newId,
        ref: rec.path,
        name: rec.title,
        category: normalizeItemCategory(rec.category),
        rarity: normalizeItemRarity(rec.rarity),
        quantity: 1,
        weight: convertedWeight,
        value: rec.value,
        stat: rec.stat,
        slot: rec.slot,
        equipped: false,
        requiresAttunement: rec.attunement,
        attuned: false,
        chargesMax: rec.charges,
        chargesUsed: rec.charges ? 0 : undefined,
        chargesReset: rec.chargesReset,
        containerId: targetContId,
        image: rec.cover,
        description: rec.bodyExcerpt || undefined,
      };
      persistState((prev) => ({
        ...prev,
        items: [...prev.items, entry],
      }));
      setSelectedItemId(newId);
      setEditorMode("closed");
      new Notice(t("backpack.editor.addedNotice", { name: rec.title }));
    },
    [
      showingEquippedInCenter,
      activeContainer?.id,
      state?.weightUnit,
      settings.weightUnit,
      persistState,
      t,
    ]
  );

  const openAddOverlay = useCallback(() => {
    setDraft(createEmptyItemDraft());
    setCatalogQuery("");
    setEditorTab(catalogItems.length > 0 ? "catalog" : "create");
    setEditorMode("add");
  }, [catalogItems.length]);

  const openEditOverlay = useCallback((item: ResolvedInventoryItem) => {
    setDraft({
      id: item.id,
      ref: item.ref,
      scope:
        item.origin === "compendium"
          ? "compendium"
          : item.origin === "campaign"
          ? "campaign"
          : "quick",
      name: item.name,
      category: item.category,
      rarity: item.rarity,
      quantity: String(item.quantity),
      weight: String(item.weight),
      value: item.value ?? "",
      stat: item.stat ?? "",
      attackBonus: item.attackBonus ?? "",
      damageType: item.damageType ?? "",
      slot: item.slot ?? "",
      requiresAttunement: Boolean(item.requiresAttunement),
      isQuestRelic: Boolean(item.isQuestRelic),
      chargesMax: item.chargesMax !== undefined ? String(item.chargesMax) : "",
      chargesReset: item.chargesReset ?? "short",
      image: item.image ?? "",
      flavor: item.flavor ?? "",
      description: item.description ?? "",
    });
    setEditorTab("create");
    setEditorMode("edit");
    setOverflowMenuOpen(false);
  }, []);

  const handleSaveDraft = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const name = draft.name.trim();
      if (!name || savingItem) return;
      setSavingItem(true);
      try {
        const qty = Math.max(1, Number.parseInt(draft.quantity, 10) || 1);
        const weight = Math.max(
          0,
          Math.round((Number.parseFloat(draft.weight.replace(",", ".")) || 0) * 100) / 100
        );
        const chargesMaxNum = Number.parseInt(draft.chargesMax, 10);
        const chargesMax =
          Number.isFinite(chargesMaxNum) && chargesMaxNum > 0
            ? chargesMaxNum
            : undefined;
        const targetContId = showingEquippedInCenter
          ? "backpack"
          : activeContainer?.id ?? "backpack";

        let createdRef = draft.ref;
        if (
          editorMode === "add" &&
          (draft.scope === "compendium" || draft.scope === "campaign")
        ) {
          const createdFile = await createVaultItemNoteFromBackpack(app, {
            scope: draft.scope,
            settings,
            campaign,
            holderName: draft.scope === "campaign" ? pc.title : undefined,
            weightUnit: state?.weightUnit ?? settings.weightUnit,
            item: {
              name,
              category: draft.category,
              rarity: draft.rarity,
              weight,
              value: draft.value.trim() || undefined,
              stat: draft.stat.trim() || undefined,
              slot: draft.slot.trim() || undefined,
              requiresAttunement: draft.requiresAttunement || undefined,
              chargesMax,
              chargesReset: chargesMax ? draft.chargesReset : undefined,
              image: draft.image.trim() || undefined,
              flavor: draft.flavor.trim() || undefined,
              description: draft.description.trim() || undefined,
            },
          });
          createdRef = createdFile.path;
          await refresh();
        }

        if (editorMode === "edit" && selectedItem) {
          mutateItem(selectedItem, (entry) => ({
            ...entry,
            name,
            category: draft.category,
            rarity: draft.rarity,
            quantity: qty,
            weight,
            value: draft.value.trim() || undefined,
            stat: draft.stat.trim() || undefined,
            attackBonus: draft.attackBonus.trim() || undefined,
            damageType: draft.damageType.trim() || undefined,
            slot: draft.slot.trim() || undefined,
            requiresAttunement: draft.requiresAttunement || undefined,
            isQuestRelic: draft.isQuestRelic || undefined,
            chargesMax,
            chargesUsed:
              chargesMax !== undefined
                ? Math.min(chargesMax, entry.chargesUsed ?? 0)
                : undefined,
            chargesReset: chargesMax ? draft.chargesReset : undefined,
            image: draft.image.trim() || undefined,
            flavor: draft.flavor.trim() || undefined,
            description: draft.description.trim() || undefined,
          }));
        } else {
          const newId = `${slugify(name)}-${Date.now().toString(36)}`;
          const newEntry: BackpackItemEntry = {
            id: newId,
            ref: createdRef,
            name,
            category: draft.category,
            rarity: draft.rarity,
            quantity: qty,
            weight,
            value: draft.value.trim() || undefined,
            stat: draft.stat.trim() || undefined,
            attackBonus: draft.attackBonus.trim() || undefined,
            damageType: draft.damageType.trim() || undefined,
            slot: draft.slot.trim() || undefined,
            equipped: false,
            requiresAttunement: draft.requiresAttunement || undefined,
            attuned: false,
            isQuestRelic: draft.isQuestRelic || undefined,
            chargesMax,
            chargesUsed: chargesMax ? 0 : undefined,
            chargesReset: chargesMax ? draft.chargesReset : undefined,
            containerId: targetContId,
            image: draft.image.trim() || undefined,
            flavor: draft.flavor.trim() || undefined,
            description: draft.description.trim() || undefined,
          };
          persistState((prev) => ({
            ...prev,
            items: [...prev.items, newEntry],
          }));
          setSelectedItemId(newId);
          new Notice(
            createdRef
              ? t("backpack.editor.createdCatalogNotice", { name })
              : t("backpack.editor.addedNotice", { name })
          );
        }

        setEditorMode("closed");
      } finally {
        setSavingItem(false);
      }
    },
    [
      draft,
      savingItem,
      showingEquippedInCenter,
      activeContainer?.id,
      editorMode,
      app,
      settings,
      campaign,
      pc.title,
      refresh,
      selectedItem,
      mutateItem,
      persistState,
      t,
    ]
  );

  const selectedArtUrl = selectedItem ? resolveItemArt(selectedItem) : undefined;
  const pcSubtitle = [
    pc.className ?? pc.sheetSummary?.classSummary,
    pc.level !== undefined
      ? t("party.levelShort", { level: pc.level })
      : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  const currencyTotalPo = state ? computeCurrencyTotalInPo(state.currency) : 0;

  const content = (
    <div
      className={
        embedded ? "rvh-bp-modal rvh-bp-modal--embedded" : "rvh-bp-modal"
      }
      role="dialog"
      aria-modal="true"
      aria-labelledby="rvh-bp-modal-title"
    >
      {/* ================= SINGLE-ROW CLEAN HEADER ================= */}
      <header className="rvh-bp-header">
        <div className="rvh-bp-header-brand">
          <span className="rvh-bp-brand-icon" aria-hidden="true">
            <IconBackpack size={20} />
          </span>
          <div className="rvh-bp-brand-text">
            <h2 id="rvh-bp-modal-title" className="rvh-bp-title">
              {t("backpack.title", { name: pc.title })}
            </h2>
            {pcSubtitle && <span className="rvh-bp-subtitle">{pcSubtitle}</span>}
          </div>
        </div>

        {/* Semantic Carry Weight Bar (calm gold normal -> amber heavy -> crimson overloaded) */}
        {state && (
          <div className="rvh-bp-weight-wrap" ref={weightRef}>
            <button
              type="button"
              className="rvh-bp-weight-trigger"
              onClick={() => {
                setWeightConfigOpen((prev) => !prev);
                setCurrencyOpen(false);
              }}
              title={t("backpack.weightConfigTitle")}
            >
              <span className="rvh-bp-weight-label">
                {headerWeightInfo.label}
              </span>
              <span className="rvh-bp-weight-track">
                <span
                  className={`rvh-bp-weight-fill rvh-bp-weight-fill--${headerWeightInfo.status}`}
                  style={{ width: `${headerWeightInfo.percent}%` }}
                />
              </span>
            </button>

            {weightConfigOpen && (
              <div className="rvh-bp-popover rvh-bp-weight-popover">
                <div className="rvh-bp-popover-title">
                  {t("backpack.weightConfigTitle")}
                </div>
                <label className="rvh-bp-popover-field">
                  <span>{t("backpack.weightUnit")}</span>
                  <div className="rvh-segmented">
                    {(["kg", "lb"] as WeightUnit[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        className={
                          state.weightUnit === u
                            ? "rvh-seg-btn rvh-seg-btn--active"
                            : "rvh-seg-btn"
                        }
                        onClick={() =>
                          persistState((prev) =>
                            convertBackpackWeightUnit(prev, u)
                          )
                        }
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </label>
                <label className="rvh-bp-popover-field">
                  <span>{t("backpack.carryCapacity")} ({state.weightUnit})</span>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    className="rvh-input"
                    value={state.carryCapacity}
                    onChange={(e) => {
                      const val = Math.max(
                        1,
                        Number.parseFloat(e.target.value) || 1
                      );
                      persistState((prev) => ({
                        ...prev,
                        carryCapacity: val,
                      }));
                    }}
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {/* Unified Clickable Metallic Coin Pouch (NO ambiguous global -/+ buttons!) */}
        <div className="rvh-bp-header-right">
          {state && (
            <div className="rvh-bp-currency-wrap" ref={currencyRef}>
              <button
                type="button"
                className={
                  currencyOpen
                    ? "rvh-bp-coin-pouch rvh-bp-coin-pouch--open"
                    : "rvh-bp-coin-pouch"
                }
                onClick={() => {
                  setCurrencyOpen((prev) => !prev);
                  setWeightConfigOpen(false);
                }}
                aria-expanded={currencyOpen}
                title={t("backpack.currencyTitle")}
              >
                <span className="rvh-bp-coin rvh-bp-coin--pl">
                  <i className="rvh-bp-coin-dot" />
                  <strong>{state.currency.pl}</strong>
                  <span>{lang === "pt-BR" ? "PL" : "PP"}</span>
                </span>
                <span className="rvh-bp-coin rvh-bp-coin--po">
                  <i className="rvh-bp-coin-dot" />
                  <strong>{state.currency.po}</strong>
                  <span>{lang === "pt-BR" ? "PO" : "GP"}</span>
                </span>
                <span className="rvh-bp-coin rvh-bp-coin--pp">
                  <i className="rvh-bp-coin-dot" />
                  <strong>{state.currency.pp}</strong>
                  <span>{lang === "pt-BR" ? "PP" : "SP"}</span>
                </span>
                <span className="rvh-bp-coin rvh-bp-coin--pc">
                  <i className="rvh-bp-coin-dot" />
                  <strong>{state.currency.pc}</strong>
                  <span>{lang === "pt-BR" ? "PC" : "CP"}</span>
                </span>
                <span className="rvh-bp-coin-trigger-icons">
                  <IconArrowLeftRight size={12} />
                  <IconChevronDown size={11} />
                </span>
              </button>

              {currencyOpen && (
                <div className="rvh-bp-popover rvh-bp-currency-popover">
                  <div className="rvh-bp-popover-head">
                    <strong>{t("backpack.currencyTitle")}</strong>
                    <span className="rvh-bp-currency-total">
                      {t("backpack.currencyTotal", {
                        total: currencyTotalPo.toLocaleString(
                          lang === "pt-BR" ? "pt-BR" : "en-US"
                        ),
                      })}
                    </span>
                  </div>

                  <div className="rvh-bp-currency-rows">
                    {(["pl", "po", "pp", "pc"] as (keyof CurrencyPouch)[]).map(
                      (denom) => (
                        <div key={denom} className="rvh-bp-currency-row">
                          <span className={`rvh-bp-coin rvh-bp-coin--${denom}`}>
                            <i className="rvh-bp-coin-dot" />
                            <span>{t(`backpack.currency.${denom}`)}</span>
                          </span>
                          <div className="rvh-bp-stepper">
                            <button
                              type="button"
                              className="rvh-bp-step-btn"
                              onClick={() => handleCurrencyDelta(denom, -1)}
                              aria-label="-1"
                            >
                              <IconMinus size={11} />
                            </button>
                            <input
                              type="number"
                              min={0}
                              className="rvh-bp-step-input"
                              value={state.currency[denom]}
                              onChange={(e) =>
                                handleCurrencyDirectSet(denom, e.target.value)
                              }
                            />
                            <button
                              type="button"
                              className="rvh-bp-step-btn"
                              onClick={() => handleCurrencyDelta(denom, 1)}
                              aria-label="+1"
                            >
                              <IconPlus size={11} />
                            </button>
                          </div>
                        </div>
                      )
                    )}
                  </div>

                  <div className="rvh-bp-currency-tx">
                    <input
                      type="number"
                      min={1}
                      className="rvh-input rvh-bp-tx-input"
                      value={txAmount}
                      onChange={(e) => setTxAmount(e.target.value)}
                      placeholder={t("backpack.currency.amount")}
                    />
                    <select
                      className="rvh-input rvh-bp-tx-select"
                      value={txDenom}
                      onChange={(e) =>
                        setTxDenom(e.target.value as keyof CurrencyPouch)
                      }
                    >
                      <option value="pl">{lang === "pt-BR" ? "PL" : "PP"}</option>
                      <option value="po">{lang === "pt-BR" ? "PO" : "GP"}</option>
                      <option value="pp">{lang === "pt-BR" ? "PP" : "SP"}</option>
                      <option value="pc">{lang === "pt-BR" ? "PC" : "CP"}</option>
                    </select>
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--sm rvh-bp-btn-emerald-soft"
                      onClick={() => handleCurrencyQuickTx("add")}
                    >
                      {t("backpack.currency.addLoot")}
                    </button>
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--sm rvh-bp-btn-danger-soft"
                      onClick={() => handleCurrencyQuickTx("spend")}
                    >
                      {t("backpack.currency.spend")}
                    </button>
                  </div>

                  <div className="rvh-bp-currency-footer">
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--sm rvh-bp-action-sec"
                      onClick={handleOptimizeCurrency}
                    >
                      <IconArrowLeftRight size={12} />
                      <span>{t("backpack.currency.optimize")}</span>
                    </button>
                    {pc.sheetNotePath && (
                      <span className="rvh-bp-synced-note">
                        <i className="rvh-bp-synced-dot" />
                        <span>{t("backpack.currency.syncedHint")}</span>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <span className="rvh-bp-header-divider" aria-hidden="true" />

          <button
            type="button"
            className="rvh-icon-btn rvh-bp-close-btn"
            onClick={onClose}
            aria-label={t("action.close")}
            title={t("action.close")}
          >
            <IconClose size={17} />
          </button>
        </div>
      </header>

      {/* ================= 3-COLUMN MAIN WORKSPACE ================= */}
      {loading || !state ? (
        <div className="rvh-bp-loading">{t("sheets.ttrpg.loading")}</div>
      ) : (
        <div className="rvh-bp-body">
          {/* COLUMN 1: EQUIPPED + UNIQUE ATTUNEMENT FOOTER */}
          <aside className="rvh-bp-equipped-col">
            <div className="rvh-bp-col-head">
              <span className="rvh-bp-col-title">
                {t("backpack.equippedHeading")}
              </span>
              <span className="rvh-bp-col-count">
                {equippedItems.length === 1
                  ? t("backpack.equippedCountSingular")
                  : t("backpack.equippedCount", { count: equippedItems.length })}
              </span>
            </div>

            <div className="rvh-bp-equipped-list">
              {equippedItems.length === 0 ? (
                <p className="rvh-bp-empty-note">{t("backpack.equippedEmpty")}</p>
              ) : (
                equippedItems.map((item) => {
                  const isSelected = item.id === selectedItemId;
                  const artUrl = resolveItemArt(item);
                  const slotLabel =
                    item.slot || t(`backpack.cat.${item.category}`);
                  const weaponStats = resolveWeaponCombatStats(
                    item,
                    sheetCombatProfile
                  );
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={[
                        "rvh-bp-eq-row",
                        `rvh-bp-rarity-bar--${item.rarity}`,
                        isSelected ? "rvh-bp-eq-row--selected" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => {
                        setSelectedItemId(item.id);
                        setMobileInspectorOpen(true);
                      }}
                      onDoubleClick={() => handleToggleEquip(item)}
                    >
                      <span className="rvh-bp-eq-thumb">
                        <ItemMedia
                          src={artUrl}
                          alt={item.name}
                          category={item.category}
                          iconSize={16}
                        />
                      </span>
                      <span className="rvh-bp-eq-text">
                        <strong className="rvh-bp-eq-name">{item.name}</strong>
                        <span className="rvh-bp-eq-sub">
                          <span>{slotLabel}</span>
                          {item.attuned && (
                            <span
                              className="rvh-bp-attuned-star"
                              title={t("backpack.attunedBadge")}
                            >
                              ✦
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="rvh-bp-eq-stat">
                        {weaponStats ? (
                          <span className="rvh-bp-eq-weapon-pair">
                            {weaponStats.attackBonusText && (
                              <span className="rvh-bp-eq-hit">
                                {weaponStats.attackBonusText}
                              </span>
                            )}
                            {weaponStats.damageFormula && (
                              <span>{weaponStats.damageFormula}</span>
                            )}
                          </span>
                        ) : item.stat ? (
                          <span>{item.stat}</span>
                        ) : item.isQuestRelic || item.origin === "campaign" ? (
                          <IconCrown size={13} />
                        ) : null}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* UNIQUE ATTUNEMENT TRACKER (only place on screen!) */}
            <div className="rvh-bp-attunement-box">
              <div className="rvh-bp-attunement-head">
                <span>{t("backpack.attunementHeading")}</span>
                <strong
                  className={
                    attunedItems.length > 0
                      ? "rvh-bp-attunement-count rvh-bp-attunement-count--active"
                      : "rvh-bp-attunement-count"
                  }
                >
                  {attunedItems.length} / {state.attunementMax}
                </strong>
              </div>
              <div className="rvh-bp-attunement-sockets">
                {Array.from({ length: state.attunementMax }).map((_, idx) => {
                  const attItem = attunedItems[idx];
                  if (attItem) {
                    const artUrl = resolveItemArt(attItem);
                    return (
                      <button
                        key={attItem.id}
                        type="button"
                        className={
                          attItem.id === selectedItemId
                            ? "rvh-bp-diamond-socket rvh-bp-diamond-socket--filled rvh-bp-diamond-socket--active"
                            : "rvh-bp-diamond-socket rvh-bp-diamond-socket--filled"
                        }
                        onClick={() => {
                          setSelectedItemId(attItem.id);
                          setMobileInspectorOpen(true);
                        }}
                        title={attItem.name}
                        aria-label={attItem.name}
                      >
                        <span className="rvh-bp-diamond-inner">
                          <ItemMedia
                            src={artUrl}
                            alt={attItem.name}
                            category={attItem.category}
                            iconSize={15}
                          />
                        </span>
                      </button>
                    );
                  }
                  return (
                    <span
                      key={`empty-${idx}`}
                      className="rvh-bp-diamond-socket rvh-bp-diamond-socket--empty"
                      title={t("backpack.attunementEmptySlot")}
                      aria-hidden="true"
                    />
                  );
                })}
              </div>
            </div>
          </aside>

          {/* COLUMN 2: CONTAINERS, FILTERS & DENSE VISUAL GRID / LIST */}
          <section className="rvh-bp-inventory-col">
            {/* Row 1: Physical Container Tabs + View Toggle + Gold Add CTA */}
            <div className="rvh-bp-toolbar-row">
              <div className="rvh-bp-container-tabs" role="tablist">
                {/* Shown via CSS container query when left Equipped column collapses */}
                <button
                  type="button"
                  role="tab"
                  aria-selected={showingEquippedInCenter}
                  className={
                    showingEquippedInCenter
                      ? "rvh-bp-cont-tab rvh-bp-cont-tab--equipped-mobile rvh-bp-cont-tab--active"
                      : "rvh-bp-cont-tab rvh-bp-cont-tab--equipped-mobile"
                  }
                  onClick={() => setActiveContainerId("__equipped__")}
                >
                  <span>
                    {t("backpack.equippedHeading")} ({equippedItems.length})
                  </span>
                </button>

                {state.containers.map((cont) => {
                  const count = resolvedItems.filter(
                    (i) => !i.equipped && i.containerId === cont.id
                  ).length;
                  const active = !showingEquippedInCenter && activeContainer?.id === cont.id;
                  return (
                    <button
                      key={cont.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={
                        active
                          ? "rvh-bp-cont-tab rvh-bp-cont-tab--active"
                          : "rvh-bp-cont-tab"
                      }
                      onClick={() => setActiveContainerId(cont.id)}
                    >
                      <span>
                        {cont.name} ({count})
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  className="rvh-bp-cont-add-btn"
                  onClick={() => setAddContainerOpen((prev) => !prev)}
                  title={t("backpack.addContainer")}
                  aria-label={t("backpack.addContainer")}
                >
                  <IconPlus size={13} />
                </button>
              </div>

              <div className="rvh-bp-toolbar-actions">
                <div className="rvh-segmented rvh-bp-view-switch">
                  <button
                    type="button"
                    className={
                      viewMode === "grid"
                        ? "rvh-seg-btn rvh-seg-btn--active"
                        : "rvh-seg-btn"
                    }
                    onClick={() => setViewMode("grid")}
                    title={t("backpack.viewGrid")}
                  >
                    <IconGrid size={12} />
                    <span>{t("backpack.viewGrid")}</span>
                  </button>
                  <button
                    type="button"
                    className={
                      viewMode === "list"
                        ? "rvh-seg-btn rvh-seg-btn--active"
                        : "rvh-seg-btn"
                    }
                    onClick={() => setViewMode("list")}
                    title={t("backpack.viewList")}
                  >
                    <IconList size={12} />
                    <span>{t("backpack.viewList")}</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="rvh-btn rvh-btn--sm rvh-bp-btn-gold"
                  onClick={openAddOverlay}
                >
                  <IconPlus size={13} />
                  <span>{t("backpack.addItem")}</span>
                </button>
              </div>
            </div>

            {/* Inline New Container Mini-Form */}
            {addContainerOpen && (
              <form
                className="rvh-bp-inline-container-form"
                onSubmit={handleAddContainer}
              >
                <input
                  type="text"
                  className="rvh-input"
                  value={newContainerName}
                  onChange={(e) => setNewContainerName(e.target.value)}
                  placeholder={t("backpack.containerNamePlaceholder")}
                  required
                />
                <select
                  className="rvh-input"
                  value={newContainerKind}
                  onChange={(e) =>
                    setNewContainerKind(
                      e.target.value as InventoryContainer["kind"]
                    )
                  }
                >
                  <option value="mount">
                    {t("backpack.containerKind.mount")}
                  </option>
                  <option value="bag-of-holding">
                    {t("backpack.containerKind.bagOfHolding")}
                  </option>
                  <option value="stash">
                    {t("backpack.containerKind.stash")}
                  </option>
                  <option value="backpack">
                    {t("backpack.containerKind.backpack")}
                  </option>
                </select>
                <input
                  type="number"
                  min={0}
                  className="rvh-input rvh-bp-cap-input"
                  value={newContainerCap}
                  onChange={(e) => setNewContainerCap(e.target.value)}
                  placeholder={t("backpack.containerCapacity")}
                />
                <button
                  type="submit"
                  className="rvh-btn rvh-btn--sm rvh-bp-btn-gold"
                >
                  {t("action.create")}
                </button>
                <button
                  type="button"
                  className="rvh-icon-btn rvh-icon-btn--sm"
                  onClick={() => setAddContainerOpen(false)}
                >
                  <IconClose size={13} />
                </button>
              </form>
            )}

            {/* Row 2: Search + Sort */}
            <div className="rvh-bp-search-row">
              <div className="rvh-bp-search-box">
                <IconSearch size={13} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("backpack.searchPlaceholder")}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="rvh-bp-search-clear"
                    onClick={() => setSearchQuery("")}
                    aria-label={t("action.clearFilters")}
                  >
                    <IconClose size={11} />
                  </button>
                )}
              </div>

              <div className="rvh-bp-sort-wrap" ref={sortMenuRef}>
                <button
                  type="button"
                  className={
                    sortMenuOpen
                      ? "rvh-bp-sort-trigger rvh-bp-sort-trigger--open"
                      : "rvh-bp-sort-trigger"
                  }
                  aria-expanded={sortMenuOpen}
                  onClick={() => setSortMenuOpen((prev) => !prev)}
                >
                  <IconSort size={12} />
                  <span>{t(`backpack.sort.${sortBy}`)}</span>
                  <IconChevronDown size={12} />
                </button>
                {sortMenuOpen && (
                  <div className="rvh-bp-sort-menu" role="menu">
                    {(
                      ["type", "name", "weight", "rarity", "value"] as InventorySortBy[]
                    ).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        role="menuitemradio"
                        aria-checked={sortBy === opt}
                        className={
                          sortBy === opt
                            ? "rvh-bp-sort-option rvh-bp-sort-option--active"
                            : "rvh-bp-sort-option"
                        }
                        onClick={() => {
                          setSortBy(opt);
                          setSortMenuOpen(false);
                        }}
                      >
                        <span>{t(`backpack.sort.${opt}`)}</span>
                        {sortBy === opt && <span className="rvh-bp-sort-check">✓</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Row 3: Category Filter Pills */}
            <div className="rvh-bp-filter-pills" role="group">
              {(
                [
                  "all",
                  "equipment",
                  "consumable",
                  "magic",
                  "treasure",
                ] as InventoryCategoryFilter[]
              ).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={
                    categoryFilter === f
                      ? "rvh-bp-filter-pill rvh-bp-filter-pill--active"
                      : "rvh-bp-filter-pill"
                  }
                  onClick={() => setCategoryFilter(f)}
                >
                  {t(`backpack.filter.${f}`)}
                </button>
              ))}
            </div>

            {/* Dense Visual Grid OR Compact List (ZERO fake empty slots!) */}
            <div className="rvh-bp-items-scroll">
              {centerItems.length === 0 ? (
                <div className="rvh-bp-empty-state">
                  <IconBackpack size={28} />
                  <p>
                    {searchQuery || categoryFilter !== "all"
                      ? t("backpack.emptyFiltered")
                      : t("backpack.emptyContainer")}
                  </p>
                  {!searchQuery && categoryFilter === "all" && (
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--sm rvh-bp-btn-gold-outline"
                      onClick={openAddOverlay}
                    >
                      <IconPlus size={13} />
                      <span>{t("backpack.addItem")}</span>
                    </button>
                  )}
                </div>
              ) : viewMode === "grid" ? (
                <div className="rvh-bp-grid">
                  {centerItems.map((item) => {
                    const isSelected = item.id === selectedItemId;
                    const artUrl = resolveItemArt(item);
                    const showQuestSeal =
                      Boolean(item.isQuestRelic) ||
                      item.category === "quest" ||
                      item.origin === "campaign";
                    const showCompendiumSeal = item.origin === "compendium";
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        className={[
                          "rvh-bp-tile",
                          `rvh-bp-rarity--${item.rarity}`,
                          isSelected ? "rvh-bp-tile--selected" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={() => {
                          setSelectedItemId(item.id);
                          setMobileInspectorOpen(true);
                        }}
                        onDoubleClick={() => handleDoubleClickItem(item)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedItemId(item.id);
                            setMobileInspectorOpen(true);
                          }
                        }}
                      >
                        <div className="rvh-bp-tile-art">
                          {showQuestSeal ? (
                            <span
                              className="rvh-bp-origin-seal rvh-bp-origin-seal--relic"
                              title={t("backpack.origin.campaign")}
                            >
                              <IconCrown size={10} />
                            </span>
                          ) : showCompendiumSeal ? (
                            <span
                              className="rvh-bp-origin-seal rvh-bp-origin-seal--compendium"
                              title={t("backpack.origin.compendium")}
                            >
                              <IconBookOpen size={10} />
                            </span>
                          ) : null}

                          <ItemMedia
                            src={artUrl}
                            alt={item.name}
                            category={item.category}
                            iconSize={26}
                          />

                          {item.quantity > 1 && (
                            <span className="rvh-bp-qty-badge">
                              ×{item.quantity}
                            </span>
                          )}

                          {item.category === "consumable" && (
                            <button
                              type="button"
                              className="rvh-bp-tile-quick-use"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAdjustQuantity(item, -1, true);
                              }}
                              title={t("backpack.action.useOne")}
                            >
                              -1
                            </button>
                          )}
                        </div>
                        <span className="rvh-bp-tile-name">{item.name}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rvh-bp-list">
                  {centerItems.map((item) => {
                    const isSelected = item.id === selectedItemId;
                    const artUrl = resolveItemArt(item);
                    const totalWeight =
                      Math.round(item.weight * item.quantity * 100) / 100;
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        className={[
                          "rvh-bp-list-row",
                          `rvh-bp-rarity-bar--${item.rarity}`,
                          isSelected ? "rvh-bp-list-row--selected" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        onClick={() => {
                          setSelectedItemId(item.id);
                          setMobileInspectorOpen(true);
                        }}
                        onDoubleClick={() => handleDoubleClickItem(item)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedItemId(item.id);
                            setMobileInspectorOpen(true);
                          }
                        }}
                      >
                        <span className="rvh-bp-list-thumb">
                          <ItemMedia
                            src={artUrl}
                            alt={item.name}
                            category={item.category}
                            iconSize={15}
                          />
                        </span>
                        <span className="rvh-bp-list-name">{item.name}</span>
                        {item.rarity !== "common" && (
                          <span
                            className={`rvh-bp-rarity-pill rvh-bp-rarity-pill--${item.rarity}`}
                          >
                            {t(`backpack.rarity.${item.rarity}`)}
                          </span>
                        )}
                        {(item.category === "consumable" ||
                          item.quantity > 1) && (
                          <span
                            className="rvh-bp-inline-stepper"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="rvh-bp-step-btn"
                              onClick={() =>
                                handleAdjustQuantity(
                                  item,
                                  -1,
                                  item.category === "consumable"
                                )
                              }
                              aria-label="-1"
                            >
                              <IconMinus size={10} />
                            </button>
                            <span className="rvh-bp-inline-qty">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              className="rvh-bp-step-btn"
                              onClick={() => handleAdjustQuantity(item, 1)}
                              aria-label="+1"
                            >
                              <IconPlus size={10} />
                            </button>
                          </span>
                        )}
                        <span className="rvh-bp-list-weight">
                          {totalWeight > 0
                            ? `${totalWeight} ${state.weightUnit}`
                            : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rvh-bp-grid-hint">{t("backpack.gridHint")}</div>
          </section>

          {/* COLUMN 3: COMPLETE EDITORIAL INSPECTOR CARD */}
          <aside
            className={
              mobileInspectorOpen
                ? "rvh-bp-inspector-col rvh-bp-inspector-col--mobile-open"
                : "rvh-bp-inspector-col"
            }
          >
            {selectedItem ? (
              <div className="rvh-bp-inspector-card">
                {/* Mobile sheet close bar */}
                <div className="rvh-bp-inspector-mobile-bar">
                  <button
                    type="button"
                    className="rvh-icon-btn rvh-icon-btn--sm"
                    onClick={() => setMobileInspectorOpen(false)}
                    aria-label={t("action.close")}
                  >
                    <IconClose size={14} />
                  </button>
                </div>

                {/* Context Strip: Location + 3-Layer Origin Badge */}
                <div className="rvh-bp-inspector-context">
                  <span className="rvh-bp-inspector-loc">
                    {selectedItem.equipped
                      ? `${t("backpack.equippedHeading").toUpperCase()}${
                          selectedItem.slot ? ` · ${selectedItem.slot}` : ""
                        }`
                      : state.containers.find(
                          (c) => c.id === selectedItem.containerId
                        )?.name ?? "Mochila"}
                  </span>
                  <span
                    className={`rvh-bp-origin-pill rvh-bp-origin-pill--${selectedItem.origin}`}
                  >
                    {selectedItem.origin === "compendium" ? (
                      <IconBookOpen size={11} />
                    ) : selectedItem.origin === "campaign" ? (
                      <IconCrown size={11} />
                    ) : (
                      <IconZap size={11} />
                    )}
                    <span>{t(`backpack.origin.${selectedItem.origin}`)}</span>
                  </span>
                </div>

                {/* Adaptive Artwork Frame (16:10 for image/GIF/video; sleek 112px emblem stage when no artwork) */}
                {selectedArtUrl ? (
                  <div className="rvh-bp-inspector-art">
                    <ItemMedia
                      src={selectedArtUrl}
                      alt={selectedItem.name}
                      category={selectedItem.category}
                    />
                  </div>
                ) : (
                  <div
                    className={`rvh-bp-inspector-emblem-stage rvh-bp-emblem-stage--${selectedItem.rarity}`}
                  >
                    <span className="rvh-bp-emblem-stage-icon">
                      <CategoryIcon category={selectedItem.category} size={38} />
                    </span>
                  </div>
                )}

                <div className="rvh-bp-inspector-title-block">
                  <h3 className="rvh-bp-inspector-title">
                    {selectedItem.name}
                  </h3>
                  <div className="rvh-bp-inspector-subrow">
                    <span>
                      {t(`backpack.cat.${selectedItem.category}`)} ·{" "}
                      <span
                        className={`rvh-bp-rarity-text--${selectedItem.rarity}`}
                      >
                        {t(`backpack.rarity.${selectedItem.rarity}`)}
                      </span>
                    </span>
                    {selectedItem.attuned && (
                      <span className="rvh-bp-attuned-pill">
                        ✦ {t("backpack.attunedBadge")}
                      </span>
                    )}
                  </div>
                </div>

                {/* Mechanical Stats Row (with Roll20 Copy Chips for Weapons) */}
                <div className="rvh-bp-inspector-stats">
                  {(() => {
                    const weaponStats = resolveWeaponCombatStats(
                      selectedItem,
                      sheetCombatProfile
                    );
                    if (weaponStats) {
                      const hitKey = `bp-hit-${selectedItem.id}`;
                      const dmgKey = `bp-dmg-${selectedItem.id}`;
                      const critKey = `bp-crit-${selectedItem.id}`;
                      return (
                        <>
                          {weaponStats.attackBonusText &&
                            weaponStats.rollAttack && (
                              <button
                                type="button"
                                className={
                                  copiedRollKey === hitKey
                                    ? "rvh-bp-stat-chip rvh-bp-roll-chip rvh-bp-roll-chip--hit rvh-bp-roll-chip--copied"
                                    : "rvh-bp-stat-chip rvh-bp-roll-chip rvh-bp-roll-chip--hit"
                                }
                                onClick={() =>
                                  copyRollFormula(
                                    weaponStats.rollAttack!,
                                    hitKey
                                  )
                                }
                                title={t("combat.roll.copyAttackTitle", {
                                  cmd: weaponStats.rollAttack,
                                })}
                              >
                                {copiedRollKey === hitKey ? (
                                  <IconCheck size={11} />
                                ) : (
                                  <IconCopy size={11} />
                                )}
                                <span>
                                  {t("combat.roll.hit")}{" "}
                                  {weaponStats.attackBonusText}
                                </span>
                              </button>
                            )}
                          {weaponStats.damageFormula &&
                            weaponStats.rollDamage && (
                              <button
                                type="button"
                                className={
                                  copiedRollKey === dmgKey
                                    ? "rvh-bp-stat-chip rvh-bp-roll-chip rvh-bp-roll-chip--dmg rvh-bp-roll-chip--copied"
                                    : "rvh-bp-stat-chip rvh-bp-roll-chip rvh-bp-roll-chip--dmg"
                                }
                                onClick={() =>
                                  copyRollFormula(
                                    weaponStats.rollDamage!,
                                    dmgKey
                                  )
                                }
                                title={t("combat.roll.copyDamageTitle", {
                                  cmd: weaponStats.rollDamage,
                                })}
                              >
                                {copiedRollKey === dmgKey ? (
                                  <IconCheck size={11} />
                                ) : (
                                  <IconCopy size={11} />
                                )}
                                <span>
                                  {weaponStats.damageFormula}
                                  {weaponStats.damageType
                                    ? ` · ${weaponStats.damageType}`
                                    : ""}
                                </span>
                              </button>
                            )}
                          {weaponStats.rollCrit && (
                            <button
                              type="button"
                              className={
                                copiedRollKey === critKey
                                  ? "rvh-bp-stat-chip rvh-bp-roll-chip rvh-bp-roll-chip--copied"
                                  : "rvh-bp-stat-chip rvh-bp-roll-chip"
                              }
                              onClick={() =>
                                copyRollFormula(
                                  weaponStats.rollCrit!,
                                  critKey
                                )
                              }
                              title={t("combat.roll.copyCritTitle", {
                                cmd: weaponStats.rollCrit,
                              })}
                            >
                              {copiedRollKey === critKey ? (
                                <IconCheck size={11} />
                              ) : (
                                <IconCopy size={11} />
                              )}
                              <span>{t("combat.roll.crit")}</span>
                            </button>
                          )}
                        </>
                      );
                    }
                    return selectedItem.stat ? (
                      <span className="rvh-bp-stat-chip rvh-bp-stat-chip--accent">
                        {selectedItem.stat}
                      </span>
                    ) : null;
                  })()}
                  <span className="rvh-bp-stat-chip">
                    {selectedItem.weight} {state.weightUnit}
                  </span>
                  {selectedItem.value && (
                    <span className="rvh-bp-stat-chip">
                      {selectedItem.value}
                    </span>
                  )}
                  {selectedItem.chargesMax !== undefined &&
                    selectedItem.chargesMax > 0 && (
                      <span
                        className="rvh-bp-stat-chip rvh-bp-charges-chip"
                        title={t("backpack.chargesTitle")}
                      >
                        <span>
                          {selectedItem.chargesMax -
                            (selectedItem.chargesUsed ?? 0)}
                          /{selectedItem.chargesMax}
                          {selectedItem.chargesReset
                            ? ` ${t(
                                `backpack.chargesReset.${selectedItem.chargesReset}`
                              )}`
                            : ""}
                        </span>
                        <span className="rvh-bp-charge-pips">
                          {Array.from({
                            length: Math.min(selectedItem.chargesMax, 6),
                          }).map((_, idx) => {
                            const remaining =
                              selectedItem.chargesMax! -
                              (selectedItem.chargesUsed ?? 0);
                            const lit = idx < remaining;
                            return (
                              <button
                                key={idx}
                                type="button"
                                className={
                                  lit
                                    ? "rvh-bp-charge-pip rvh-bp-charge-pip--lit"
                                    : "rvh-bp-charge-pip"
                                }
                                onClick={() =>
                                  handleToggleChargePip(selectedItem, idx)
                                }
                                aria-label={`Charge ${idx + 1}`}
                              />
                            );
                          })}
                        </span>
                      </span>
                    )}
                </div>

                {/* Structured Description */}
                <div className="rvh-bp-inspector-desc">
                  {selectedItem.flavor && (
                    <p className="rvh-bp-inspector-flavor">
                      {selectedItem.flavor}
                    </p>
                  )}
                  {selectedItem.description ? (
                    <p className="rvh-bp-inspector-body">
                      {selectedItem.description}
                    </p>
                  ) : !selectedItem.flavor ? (
                    <div className="rvh-bp-inspector-empty-desc-wrap">
                      <p className="rvh-bp-inspector-empty-desc">
                        {t("grimoire.page.noBody")}
                      </p>
                      <button
                        type="button"
                        className="rvh-bp-inline-edit-link"
                        onClick={() => openEditOverlay(selectedItem)}
                      >
                        {t("backpack.addDescOrImage")}
                      </button>
                    </div>
                  ) : null}
                </div>

                {/* Quantity Stepper for stackables / consumables */}
                {(selectedItem.category === "consumable" ||
                  selectedItem.quantity > 1) && (
                  <div className="rvh-bp-inspector-qty-row">
                    <span>{t("backpack.editor.fieldQty")}</span>
                    <div className="rvh-bp-stepper">
                      <button
                        type="button"
                        className="rvh-bp-step-btn"
                        onClick={() =>
                          handleAdjustQuantity(
                            selectedItem,
                            -1,
                            selectedItem.category === "consumable"
                          )
                        }
                      >
                        <IconMinus size={11} />
                      </button>
                      <span className="rvh-bp-inline-qty">
                        {selectedItem.quantity}
                      </span>
                      <button
                        type="button"
                        className="rvh-bp-step-btn"
                        onClick={() => handleAdjustQuantity(selectedItem, 1)}
                      >
                        <IconPlus size={11} />
                      </button>
                    </div>
                  </div>
                )}

                {/* Complete Action Hierarchy Footer */}
                <div className="rvh-bp-inspector-actions">
                  {selectedItem.category === "consumable" ? (
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--full rvh-bp-btn-gold"
                      onClick={() =>
                        handleAdjustQuantity(selectedItem, -1, true)
                      }
                    >
                      <IconFlask size={14} />
                      <span>{t("backpack.action.useOne")}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={
                        selectedItem.equipped
                          ? "rvh-btn rvh-btn--full rvh-bp-btn-danger"
                          : "rvh-btn rvh-btn--full rvh-bp-btn-gold"
                      }
                      onClick={() => handleToggleEquip(selectedItem)}
                    >
                      <span>
                        {selectedItem.equipped
                          ? t("backpack.action.unequip")
                          : t("backpack.action.equip")}
                      </span>
                    </button>
                  )}

                  <div className="rvh-bp-inspector-sec-row">
                    {(selectedItem.requiresAttunement ||
                      selectedItem.attuned ||
                      selectedItem.rarity !== "common" ||
                      selectedItem.category === "magic") && (
                      <button
                        type="button"
                        className={
                          selectedItem.attuned
                            ? "rvh-btn rvh-btn--sm rvh-bp-action-sec rvh-bp-attune-btn--active"
                            : "rvh-btn rvh-btn--sm rvh-bp-action-sec"
                        }
                        onClick={() => handleToggleAttune(selectedItem)}
                      >
                        <span>
                          {selectedItem.attuned
                            ? t("backpack.action.unattune")
                            : t("backpack.action.attune")}
                        </span>
                        <IconDiamond size={11} />
                      </button>
                    )}

                    <div className="rvh-bp-move-wrap" ref={moveRef}>
                      <button
                        type="button"
                        className="rvh-btn rvh-btn--sm rvh-btn--full rvh-bp-action-sec"
                        onClick={() => setMoveMenuOpen((prev) => !prev)}
                      >
                        <span>{t("backpack.action.moveTo")}</span>
                        <IconChevronDown size={11} />
                      </button>
                      {moveMenuOpen && (
                        <div className="rvh-bp-mini-menu">
                          {state.containers.map((cont) => (
                            <button
                              key={cont.id}
                              type="button"
                              className="rvh-bp-mini-menu-item"
                              disabled={
                                !selectedItem.equipped &&
                                selectedItem.containerId === cont.id
                              }
                              onClick={() =>
                                handleMoveToContainer(selectedItem, cont.id)
                              }
                            >
                              {cont.name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="rvh-bp-inspector-util-row">
                    {selectedItem.notePath ? (
                      <button
                        type="button"
                        className="rvh-btn rvh-btn--sm rvh-bp-action-sec rvh-bp-util-main-btn"
                        onClick={() => {
                          void openNote(selectedItem.notePath!);
                          onClose();
                        }}
                      >
                        <span>{t("backpack.action.openNote")}</span>
                        <IconExternalLink size={12} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="rvh-btn rvh-btn--sm rvh-bp-action-sec rvh-bp-util-main-btn"
                        onClick={() => openEditOverlay(selectedItem)}
                      >
                        <IconEdit size={12} />
                        <span>{t("backpack.action.editItem")}</span>
                      </button>
                    )}

                    <div className="rvh-bp-overflow-wrap" ref={overflowRef}>
                      <button
                        type="button"
                        className="rvh-bp-action-sec rvh-bp-overflow-btn"
                        onClick={() => setOverflowMenuOpen((prev) => !prev)}
                        aria-label="More actions"
                      >
                        <IconMoreHorizontal size={15} />
                      </button>
                      {overflowMenuOpen && (
                        <div className="rvh-bp-mini-menu rvh-bp-mini-menu--right">
                          <button
                            type="button"
                            className="rvh-bp-mini-menu-item"
                            onClick={() => openEditOverlay(selectedItem)}
                          >
                            <IconEdit size={12} />
                            <span>{t("backpack.action.editItem")}</span>
                          </button>
                          <button
                            type="button"
                            className="rvh-bp-mini-menu-item"
                            onClick={() => handleDuplicateItem(selectedItem)}
                          >
                            <IconScroll size={12} />
                            <span>{t("backpack.action.duplicate")}</span>
                          </button>
                          <button
                            type="button"
                            className="rvh-bp-mini-menu-item rvh-bp-mini-menu-item--danger"
                            onClick={() => handleRemoveItem(selectedItem)}
                          >
                            <IconTrash size={12} />
                            <span>{t("backpack.action.remove")}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rvh-bp-inspector-empty">
                <IconBackpack size={28} />
                <h3>{t("backpack.inspectorEmptyTitle")}</h3>
                <p>{t("backpack.inspectorEmptyBody")}</p>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ================= ADD / EDIT ITEM OVERLAY ================= */}
      {editorMode !== "closed" && state && (
        <div
          className="rvh-bp-editor-backdrop"
          onClick={() => setEditorMode("closed")}
        >
          <div
            className="rvh-bp-editor-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rvh-bp-editor-head">
              <h3>
                {editorMode === "edit"
                  ? t("backpack.editor.editTitle")
                  : t("backpack.editor.addTitle")}
              </h3>
              <button
                type="button"
                className="rvh-icon-btn rvh-icon-btn--sm"
                onClick={() => setEditorMode("closed")}
                aria-label={t("action.close")}
              >
                <IconClose size={15} />
              </button>
            </div>

            {editorMode === "add" && (
              <div className="rvh-bp-editor-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorTab === "catalog"}
                  className={
                    editorTab === "catalog"
                      ? "rvh-bp-editor-tab rvh-bp-editor-tab--active"
                      : "rvh-bp-editor-tab"
                  }
                  onClick={() => setEditorTab("catalog")}
                >
                  <IconBookOpen size={13} />
                  <span>{t("backpack.editor.tabCatalog")}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={editorTab === "create"}
                  className={
                    editorTab === "create"
                      ? "rvh-bp-editor-tab rvh-bp-editor-tab--active"
                      : "rvh-bp-editor-tab"
                  }
                  onClick={() => setEditorTab("create")}
                >
                  <IconPlus size={13} />
                  <span>{t("backpack.editor.tabCreate")}</span>
                </button>
              </div>
            )}

            {editorMode === "add" && editorTab === "catalog" ? (
              <div className="rvh-bp-catalog-panel">
                <div className="rvh-bp-search-box">
                  <IconSearch size={13} />
                  <input
                    type="text"
                    value={catalogQuery}
                    onChange={(e) => setCatalogQuery(e.target.value)}
                    placeholder={t("backpack.editor.catalogSearch")}
                  />
                </div>

                {catalogItems.length === 0 ? (
                  <p className="rvh-bp-empty-note">
                    {t("backpack.editor.catalogEmpty")}
                  </p>
                ) : (
                  <div className="rvh-bp-catalog-list">
                    {catalogItems.map((rec) => {
                      const art = resolveImageSrc(rec.cover, rec.path);
                      const rarity = normalizeItemRarity(rec.rarity);
                      const cat = normalizeItemCategory(rec.category);
                      const isGlobal = Boolean(rec.isGlobal) || !rec.campaignSlug;
                      return (
                        <div key={rec.path} className="rvh-bp-catalog-row">
                          <span className="rvh-bp-list-thumb">
                            <ItemMedia
                              src={art}
                              alt={rec.title}
                              category={cat}
                              iconSize={16}
                            />
                          </span>
                          <div className="rvh-bp-catalog-info">
                            <strong>{rec.title}</strong>
                            <span className="rvh-bp-catalog-meta">
                              <span>
                                {isGlobal
                                  ? t("backpack.origin.compendium")
                                  : t("backpack.origin.campaign")}
                              </span>
                              <span>·</span>
                              <span className={`rvh-bp-rarity-text--${rarity}`}>
                                {t(`backpack.rarity.${rarity}`)}
                              </span>
                              {rec.weight !== undefined && (
                                <>
                                  <span>·</span>
                                  <span>
                                    {resolveItemWeightInUnit(
                                      rec.weight,
                                      rec.weightUnit,
                                      state.weightUnit
                                    )}{" "}
                                    {state.weightUnit}
                                  </span>
                                </>
                              )}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="rvh-btn rvh-btn--sm rvh-bp-btn-gold"
                            onClick={() => handleAddFromCatalog(rec)}
                          >
                            <IconPlus size={12} />
                            <span>{t("backpack.editor.addFromCatalog")}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <form
                className="rvh-bp-editor-form"
                onSubmit={(e) => void handleSaveDraft(e)}
              >
                <div className="rvh-bp-editor-scroll">
                {editorMode === "add" && (
                  <div className="rvh-bp-form-field rvh-bp-form-field--full">
                    <span>{t("backpack.editor.scopeLabel")}</span>
                    <div className="rvh-bp-scope-cards">
                      {(["quick", "compendium", "campaign"] as const).map(
                        (sc) => {
                          const active = draft.scope === sc;
                          return (
                            <button
                              key={sc}
                              type="button"
                              className={
                                active
                                  ? "rvh-bp-scope-card rvh-bp-scope-card--active"
                                  : "rvh-bp-scope-card"
                              }
                              onClick={() =>
                                setDraft((d) => ({ ...d, scope: sc }))
                              }
                            >
                              <strong>
                                {t(
                                  sc === "quick"
                                    ? "backpack.editor.scopeQuick"
                                    : sc === "compendium"
                                    ? "backpack.editor.scopeCompendium"
                                    : "backpack.editor.scopeCampaign"
                                )}
                              </strong>
                              <span>
                                {t(
                                  sc === "quick"
                                    ? "backpack.editor.scopeQuickSub"
                                    : sc === "compendium"
                                    ? "backpack.editor.scopeCompendiumSub"
                                    : "backpack.editor.scopeCampaignSub"
                                )}
                              </span>
                            </button>
                          );
                        }
                      )}
                    </div>
                  </div>
                )}

                <div className="rvh-bp-form-grid">
                  <label className="rvh-bp-form-field rvh-bp-form-field--span3">
                    <span>{t("backpack.editor.fieldName")}</span>
                    <input
                      type="text"
                      className="rvh-input"
                      value={draft.name}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, name: e.target.value }))
                      }
                      required
                    />
                  </label>

                  <label className="rvh-bp-form-field">
                    <span>{t("backpack.editor.fieldCategory")}</span>
                    <select
                      className="rvh-input"
                      value={draft.category}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          category: e.target.value as InventoryItemCategory,
                        }))
                      }
                    >
                      {(
                        [
                          "weapon",
                          "shield",
                          "armor",
                          "consumable",
                          "magic",
                          "treasure",
                          "quest",
                          "gear",
                        ] as InventoryItemCategory[]
                      ).map((cat) => (
                        <option key={cat} value={cat}>
                          {t(`backpack.cat.${cat}`)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="rvh-bp-form-field">
                    <span>{t("backpack.editor.fieldRarity")}</span>
                    <select
                      className="rvh-input"
                      value={draft.rarity}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          rarity: e.target.value as ItemRarity,
                        }))
                      }
                    >
                      {(
                        [
                          "common",
                          "uncommon",
                          "rare",
                          "very-rare",
                          "legendary",
                          "artifact",
                        ] as ItemRarity[]
                      ).map((rar) => (
                        <option key={rar} value={rar}>
                          {t(`backpack.rarity.${rar}`)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="rvh-bp-form-field">
                    <span>{t("backpack.editor.fieldQty")}</span>
                    <input
                      type="number"
                      min={1}
                      className="rvh-input"
                      value={draft.quantity}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, quantity: e.target.value }))
                      }
                    />
                  </label>

                  <label className="rvh-bp-form-field">
                    <span>
                      {t("backpack.editor.fieldWeight", {
                        unit: state.weightUnit,
                      })}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      className="rvh-input"
                      value={draft.weight}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, weight: e.target.value }))
                      }
                    />
                  </label>

                  <label className="rvh-bp-form-field">
                    <span>{t("backpack.editor.fieldValue")}</span>
                    <input
                      type="text"
                      className="rvh-input"
                      value={draft.value}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, value: e.target.value }))
                      }
                      placeholder="50 PO"
                    />
                  </label>

                  <label className="rvh-bp-form-field">
                    <span>{t("backpack.editor.fieldStat")}</span>
                    <input
                      type="text"
                      className="rvh-input"
                      value={draft.stat}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, stat: e.target.value }))
                      }
                      placeholder="+2 CA / 1d8"
                    />
                  </label>

                  {draft.category === "weapon" && (
                    <>
                      <label className="rvh-bp-form-field">
                        <span>{t("backpack.editor.fieldAttackBonus")}</span>
                        <input
                          type="text"
                          className="rvh-input"
                          value={draft.attackBonus}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              attackBonus: e.target.value,
                            }))
                          }
                          placeholder={t(
                            "backpack.editor.fieldAttackBonusPlaceholder"
                          )}
                        />
                      </label>

                      <label className="rvh-bp-form-field">
                        <span>{t("backpack.editor.fieldDamageType")}</span>
                        <input
                          type="text"
                          className="rvh-input"
                          value={draft.damageType}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              damageType: e.target.value,
                            }))
                          }
                          placeholder={t(
                            "backpack.editor.fieldDamageTypePlaceholder"
                          )}
                        />
                      </label>
                    </>
                  )}

                  <label className="rvh-bp-form-field">
                    <span>{t("backpack.editor.fieldSlot")}</span>
                    <input
                      type="text"
                      className="rvh-input"
                      value={draft.slot}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, slot: e.target.value }))
                      }
                      placeholder="Mão Secundária"
                    />
                  </label>

                  <label className="rvh-bp-form-field">
                    <span>{t("backpack.editor.fieldCharges")}</span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      className="rvh-input"
                      value={draft.chargesMax}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, chargesMax: e.target.value }))
                      }
                      placeholder="0"
                    />
                  </label>

                  <label className="rvh-bp-form-field">
                    <span>{t("backpack.editor.fieldReset")}</span>
                    <select
                      className="rvh-input"
                      value={draft.chargesReset}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          chargesReset: e.target
                            .value as ItemDraftForm["chargesReset"],
                        }))
                      }
                    >
                      <option value="short">
                        {t("backpack.chargesReset.short")}
                      </option>
                      <option value="long">
                        {t("backpack.chargesReset.long")}
                      </option>
                      <option value="dawn">
                        {t("backpack.chargesReset.dawn")}
                      </option>
                      <option value="manual">
                        {t("backpack.chargesReset.manual")}
                      </option>
                    </select>
                  </label>

                  <label className="rvh-bp-form-field rvh-bp-form-field--full">
                    <span>{t("backpack.editor.fieldImage")}</span>
                    <input
                      type="text"
                      className="rvh-input"
                      value={draft.image}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, image: e.target.value }))
                      }
                      placeholder={t("backpack.editor.fieldImagePlaceholder")}
                    />
                  </label>

                  <label className="rvh-bp-form-field rvh-bp-form-field--full">
                    <span>{t("backpack.editor.fieldFlavor")}</span>
                    <input
                      type="text"
                      className="rvh-input"
                      value={draft.flavor}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, flavor: e.target.value }))
                      }
                    />
                  </label>

                  <label className="rvh-bp-form-field rvh-bp-form-field--full">
                    <span>{t("backpack.editor.fieldDesc")}</span>
                    <textarea
                      rows={3}
                      className="rvh-input"
                      value={draft.description}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, description: e.target.value }))
                      }
                    />
                  </label>
                </div>

                <div className="rvh-bp-form-checks">
                  <label className="rvh-bp-check-label">
                    <input
                      type="checkbox"
                      checked={draft.requiresAttunement}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          requiresAttunement: e.target.checked,
                        }))
                      }
                    />
                    <span>{t("backpack.editor.fieldAttunement")}</span>
                  </label>
                  <label className="rvh-bp-check-label">
                    <input
                      type="checkbox"
                      checked={draft.isQuestRelic}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          isQuestRelic: e.target.checked,
                        }))
                      }
                    />
                    <span>{t("backpack.editor.fieldQuest")}</span>
                  </label>
                </div>
                </div>

                <div className="rvh-bp-editor-footer">
                  <button
                    type="button"
                    className="rvh-btn rvh-bp-action-sec"
                    onClick={() => setEditorMode("closed")}
                  >
                    {t("action.cancel")}
                  </button>
                  <button
                    type="submit"
                    className="rvh-btn rvh-bp-btn-gold"
                    disabled={savingItem}
                  >
                    {t("backpack.editor.saveItem")}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="rvh-modal-backdrop" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()}>{content}</div>
    </div>
  );
};
