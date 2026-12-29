export interface NavigationHistory<T> {
  readonly entries: readonly T[];
  readonly index: number;
  readonly maxSize: number;
}

export interface NavigationStepResult<T> {
  readonly history: NavigationHistory<T>;
  readonly entry: T;
  readonly changed: boolean;
}

export const DEFAULT_HISTORY_MAX_SIZE = 60;

/**
 * Creates a new immutable navigation history stack seeded with an initial entry.
 */
export function createHistory<T>(
  initial: T,
  maxSize: number = DEFAULT_HISTORY_MAX_SIZE
): NavigationHistory<T> {
  const safeMax = Math.max(1, Math.floor(maxSize));
  return {
    entries: [initial],
    index: 0,
    maxSize: safeMax,
  };
}

/**
 * Returns the active entry at the current cursor position.
 */
export function currentEntry<T>(history: NavigationHistory<T>): T {
  return history.entries[history.index];
}

export function canGoBack<T>(history: NavigationHistory<T>): boolean {
  return history.index > 0;
}

export function canGoForward<T>(history: NavigationHistory<T>): boolean {
  return history.index < history.entries.length - 1;
}

/**
 * Pushes a new entry onto the history stack:
 * - Ignores consecutive identical entries (via `isEqual`, defaulting to `Object.is`).
 * - Truncates any forward entries ahead of the current cursor.
 * - Drops the oldest entries if the stack exceeds `maxSize`.
 */
export function pushHistory<T>(
  history: NavigationHistory<T>,
  entry: T,
  isEqual: (a: T, b: T) => boolean = Object.is
): NavigationHistory<T> {
  const current = currentEntry(history);
  if (isEqual(current, entry)) {
    return history;
  }

  const base = history.entries.slice(0, history.index + 1);
  base.push(entry);

  const overflow = base.length - history.maxSize;
  const trimmed = overflow > 0 ? base.slice(overflow) : base;

  return {
    entries: trimmed,
    index: trimmed.length - 1,
    maxSize: history.maxSize,
  };
}

/**
 * Replaces the current entry in-place without creating a new history step or
 * altering back/forward entries (useful for silent layout re-anchoring).
 */
export function replaceCurrentEntry<T>(
  history: NavigationHistory<T>,
  entry: T
): NavigationHistory<T> {
  const nextEntries = history.entries.slice();
  nextEntries[history.index] = entry;
  return {
    entries: nextEntries,
    index: history.index,
    maxSize: history.maxSize,
  };
}

/**
 * Steps one entry backward in history if possible.
 */
export function goBack<T>(
  history: NavigationHistory<T>
): NavigationStepResult<T> {
  if (!canGoBack(history)) {
    return {
      history,
      entry: currentEntry(history),
      changed: false,
    };
  }
  const nextIndex = history.index - 1;
  const nextHistory: NavigationHistory<T> = {
    entries: history.entries,
    index: nextIndex,
    maxSize: history.maxSize,
  };
  return {
    history: nextHistory,
    entry: nextHistory.entries[nextIndex],
    changed: true,
  };
}

/**
 * Steps one entry forward in history if possible.
 */
export function goForward<T>(
  history: NavigationHistory<T>
): NavigationStepResult<T> {
  if (!canGoForward(history)) {
    return {
      history,
      entry: currentEntry(history),
      changed: false,
    };
  }
  const nextIndex = history.index + 1;
  const nextHistory: NavigationHistory<T> = {
    entries: history.entries,
    index: nextIndex,
    maxSize: history.maxSize,
  };
  return {
    history: nextHistory,
    entry: nextHistory.entries[nextIndex],
    changed: true,
  };
}

// ---------------------------------------------------------------------------
// RPG Vault Hub Navigable Route Model (3-Tab Architecture)
// ---------------------------------------------------------------------------

export type HubTopMode = "hub" | "notebooks" | "chronicle";

export type HubGlobalTab = "storefront" | "characters" | "supplements";

export type HubCampaignTab =
  | "book"
  | "npcs"
  | "locations"
  | "lore"
  | "items"
  | "party"
  | "bestiary";

export type HubRoute =
  | {
      readonly mode: "hub";
      readonly kind: "global";
      readonly globalTab: HubGlobalTab;
      readonly entityPath?: string;
    }
  | {
      readonly mode: "hub";
      readonly kind: "campaign";
      readonly campaignSlug: string;
      readonly campaignTab: HubCampaignTab;
      readonly sessionPath?: string;
      readonly entityPath?: string;
    }
  | {
      readonly mode: "notebooks";
      readonly kind: "shelf";
      readonly shelfTab?: "characters" | "campaigns";
    }
  | {
      readonly mode: "notebooks";
      readonly kind: "book";
      readonly campaignSlug?: string;
      readonly pcPath?: string;
      readonly pageAnchor?: string;
      readonly sessionPath?: string;
    }
  | {
      readonly mode: "chronicle";
      readonly kind: "shelf";
    }
  | {
      readonly mode: "chronicle";
      readonly kind: "book";
      readonly campaignSlug: string;
      readonly pageAnchor?: string;
      readonly sessionPath?: string;
    };

export const INITIAL_HUB_ROUTE: HubRoute = {
  mode: "hub",
  kind: "global",
  globalTab: "storefront",
};

export function areHubRoutesEqual(a: HubRoute, b: HubRoute): boolean {
  if (a.mode !== b.mode || a.kind !== b.kind) return false;

  if (a.mode === "hub" && b.mode === "hub") {
    if (a.kind === "global" && b.kind === "global") {
      return (
        a.globalTab === b.globalTab &&
        (a.entityPath ?? "") === (b.entityPath ?? "")
      );
    }
    if (a.kind === "campaign" && b.kind === "campaign") {
      return (
        a.campaignSlug === b.campaignSlug &&
        a.campaignTab === b.campaignTab &&
        (a.sessionPath ?? "") === (b.sessionPath ?? "") &&
        (a.entityPath ?? "") === (b.entityPath ?? "")
      );
    }
    return false;
  }

  if (
    (a.mode === "notebooks" && b.mode === "notebooks") ||
    (a.mode === "chronicle" && b.mode === "chronicle")
  ) {
    if (a.kind === "shelf" && b.kind === "shelf") {
      if (a.mode === "notebooks" && b.mode === "notebooks") {
        return (a.shelfTab ?? "characters") === (b.shelfTab ?? "characters");
      }
      return true;
    }
    if (a.kind === "book" && b.kind === "book") {
      const aPc = a.mode === "notebooks" ? a.pcPath ?? "" : "";
      const bPc = b.mode === "notebooks" ? b.pcPath ?? "" : "";
      return (
        (a.campaignSlug ?? "") === (b.campaignSlug ?? "") &&
        aPc === bPc &&
        (a.pageAnchor ?? "") === (b.pageAnchor ?? "") &&
        (a.sessionPath ?? "") === (b.sessionPath ?? "")
      );
    }
  }

  return false;
}
