import { normalizeEntityName } from "./schema";
import type {
  AnyEntityRecord,
  BacklinkSummary,
  EntityReference,
  LocationRecord,
  VaultIndex,
} from "./types";

function toRef(entity: AnyEntityRecord): EntityReference {
  let subtitle: string | undefined;
  switch (entity.type) {
    case "npc":
      subtitle = entity.role || entity.location;
      break;
    case "pc":
      subtitle = [entity.className, entity.level ? `Nv ${entity.level}` : undefined]
        .filter(Boolean)
        .join(" · ");
      break;
    case "session":
      subtitle = entity.date || (entity.number > 0 ? `#${String(entity.number).padStart(2, "0")}` : undefined);
      break;
    case "location":
      subtitle = entity.parent;
      break;
    case "item":
      subtitle = entity.rarity || entity.holder;
      break;
    case "lore":
      subtitle = entity.category;
      break;
    case "monster":
      subtitle = entity.cr ? `ND ${entity.cr}` : entity.creatureType;
      break;
    case "campaign":
      subtitle = entity.system;
      break;
  }

  return {
    path: entity.path,
    title: entity.title,
    type: entity.type,
    subtitle,
    cover: entity.cover,
    gmOnly: entity.gmOnly,
  };
}

function createEmptySummary(): BacklinkSummary {
  return {
    residents: [],
    subLocations: [],
    members: [],
    items: [],
    sessions: [],
    related: [],
  };
}

function pushUnique(list: EntityReference[], ref: EntityReference): void {
  if (!list.some((item) => item.path === ref.path)) {
    list.push(ref);
  }
}

function matchesEntity(entity: AnyEntityRecord, rawTarget: string): boolean {
  const targetNorm = normalizeEntityName(rawTarget);
  if (!targetNorm) return false;
  return (
    normalizeEntityName(entity.title) === targetNorm ||
    normalizeEntityName(entity.fileName) === targetNorm
  );
}

export function computeBacklinks(
  index: Pick<
    VaultIndex,
    "sessions" | "npcs" | "pcs" | "locations" | "lore" | "items" | "monsters"
  >,
  campaignSlug?: string
): Record<string, BacklinkSummary> {
  const filterByCampaign = <T extends AnyEntityRecord>(records: T[]): T[] => {
    if (!campaignSlug) return records;
    return records.filter((r) => {
      if (r.type === "monster") {
        return (
          r.campaignSlug === campaignSlug ||
          r.campaigns.some((c) => normalizeEntityName(c) === normalizeEntityName(campaignSlug))
        );
      }
      return r.campaignSlug === campaignSlug;
    });
  };

  const sessions = filterByCampaign(index.sessions);
  const npcs = filterByCampaign(index.npcs);
  const pcs = filterByCampaign(index.pcs);
  const locations = filterByCampaign(index.locations);
  const lore = filterByCampaign(index.lore);
  const items = filterByCampaign(index.items);
  const monsters = filterByCampaign(index.monsters);

  const allEntities: AnyEntityRecord[] = [
    ...sessions,
    ...npcs,
    ...pcs,
    ...locations,
    ...lore,
    ...items,
    ...monsters,
  ];

  const summaries: Record<string, BacklinkSummary> = {};
  for (const entity of allEntities) {
    summaries[entity.path] = createEmptySummary();
  }

  // Name lookup map scoped to campaign (or full vault if no slug passed)
  const byName = new Map<string, AnyEntityRecord[]>();
  const registerName = (key: string, entity: AnyEntityRecord): void => {
    if (!key) return;
    const list = byName.get(key) ?? [];
    if (!list.some((e) => e.path === entity.path)) {
      list.push(entity);
      byName.set(key, list);
    }
  };

  for (const entity of allEntities) {
    registerName(normalizeEntityName(entity.title), entity);
    registerName(normalizeEntityName(entity.fileName), entity);
  }

  const resolveTargets = (
    name: string,
    sourceCampaignSlug: string
  ): AnyEntityRecord[] => {
    const candidates = byName.get(normalizeEntityName(name)) ?? [];
    if (!sourceCampaignSlug) return candidates;
    const sameCampaign = candidates.filter(
      (c) =>
        c.campaignSlug === sourceCampaignSlug ||
        c.campaignSlug === "" ||
        c.type === "monster"
    );
    return sameCampaign.length > 0 ? sameCampaign : candidates;
  };

  // 1. Location hierarchy: parent <-> child subLocations
  for (const loc of locations) {
    if (!loc.parent) continue;
    for (const parentEntity of resolveTargets(loc.parent, loc.campaignSlug)) {
      if (parentEntity.path === loc.path) continue;
      if (parentEntity.type === "location") {
        pushUnique(summaries[parentEntity.path].subLocations, toRef(loc));
        pushUnique(summaries[loc.path].related, toRef(parentEntity));
      }
    }
  }

  // 2. NPCs -> Location residents & Faction/Lore members
  for (const npc of npcs) {
    if (npc.location) {
      for (const loc of resolveTargets(npc.location, npc.campaignSlug)) {
        if (loc.path === npc.path) continue;
        pushUnique(summaries[loc.path].residents, toRef(npc));
        pushUnique(summaries[npc.path].related, toRef(loc));
      }
    }
    for (const faction of npc.factions) {
      for (const target of resolveTargets(faction, npc.campaignSlug)) {
        if (target.path === npc.path) continue;
        pushUnique(summaries[target.path].members, toRef(npc));
        pushUnique(summaries[npc.path].related, toRef(target));
      }
    }
  }

  // 3. PCs -> Faction/Lore members
  for (const pc of pcs) {
    for (const faction of pc.factions) {
      for (const target of resolveTargets(faction, pc.campaignSlug)) {
        if (target.path === pc.path) continue;
        pushUnique(summaries[target.path].members, toRef(pc));
        pushUnique(summaries[pc.path].related, toRef(target));
      }
    }
  }

  // 4. Items -> Holder (PC, NPC, Location, or Faction/Lore)
  for (const item of items) {
    if (!item.holder) continue;
    for (const holder of resolveTargets(item.holder, item.campaignSlug)) {
      if (holder.path === item.path) continue;
      pushUnique(summaries[holder.path].items, toRef(item));
      pushUnique(summaries[item.path].related, toRef(holder));
    }
  }

  // 5. Lore explicit related links
  for (const entry of lore) {
    for (const rel of entry.related) {
      for (const target of resolveTargets(rel, entry.campaignSlug)) {
        if (target.path === entry.path) continue;
        pushUnique(summaries[entry.path].related, toRef(target));
        pushUnique(summaries[target.path].related, toRef(entry));
      }
    }
  }

  // 6. Sessions -> mentioned entities (locations frontmatter + body wikilinks)
  const sortedSessions = [...sessions].sort((a, b) => a.number - b.number);
  for (const session of sortedSessions) {
    const mentionedNames = new Set<string>([
      ...session.locations,
      ...session.wikilinks,
    ]);
    for (const name of mentionedNames) {
      for (const target of resolveTargets(name, session.campaignSlug)) {
        if (target.path === session.path) continue;
        pushUnique(summaries[target.path].sessions, toRef(session));
        pushUnique(summaries[session.path].related, toRef(target));
      }
    }
  }

  // 7. Cross-entity body wikilinks (non-session)
  for (const entity of allEntities) {
    if (entity.type === "session") continue;
    for (const link of entity.wikilinks) {
      for (const target of resolveTargets(link, entity.campaignSlug)) {
        if (target.path === entity.path) continue;
        if (target.type === "session") {
          pushUnique(summaries[entity.path].sessions, toRef(target));
        } else if (
          !matchesEntity(entity, target.title)
        ) {
          pushUnique(summaries[target.path].related, toRef(entity));
        }
      }
    }
  }

  return summaries;
}

export function getEntityBacklinks(
  index: VaultIndex,
  entityPath: string
): BacklinkSummary {
  return index.backlinksByPath[entityPath] ?? createEmptySummary();
}

export interface CollectConnectionsOptions {
  gmViewEnabled?: boolean;
  limit?: number;
  excludePath?: string;
}

function normalizeConnectionPath(path: string): string {
  return path.trim().replace(/\\/g, "/").toLowerCase();
}

/**
 * Aggregates backlink references across all buckets (residents, subLocations,
 * members, items, sessions, related) and strictly deduplicates by normalized
 * entity path so no connection chip ever appears twice.
 */
export function collectUniqueBacklinkConnections(
  summary: BacklinkSummary | undefined,
  options: CollectConnectionsOptions = {}
): EntityReference[] {
  if (!summary) return [];

  const gmViewEnabled = options.gmViewEnabled ?? true;
  const limit = options.limit ?? 8;
  const excludeNorm = options.excludePath
    ? normalizeConnectionPath(options.excludePath)
    : undefined;

  const ordered: EntityReference[] = [
    ...summary.residents,
    ...summary.subLocations,
    ...summary.members,
    ...summary.items,
    ...summary.sessions,
    ...summary.related,
  ];

  const seenPaths = new Set<string>();
  const unique: EntityReference[] = [];

  for (const ref of ordered) {
    if (!gmViewEnabled && ref.gmOnly) continue;
    const normPath = normalizeConnectionPath(ref.path);
    if (!normPath) continue;
    if (excludeNorm && normPath === excludeNorm) continue;
    if (seenPaths.has(normPath)) continue;
    seenPaths.add(normPath);
    unique.push(ref);
    if (limit > 0 && unique.length >= limit) break;
  }

  return unique;
}

export interface LocationTreeNode {
  location: LocationRecord;
  children: LocationTreeNode[];
  residentCount: number;
}

export function buildLocationTree(
  locations: LocationRecord[],
  backlinksByPath: Record<string, BacklinkSummary>
): LocationTreeNode[] {
  const byNormName = new Map<string, LocationRecord>();
  for (const loc of locations) {
    byNormName.set(normalizeEntityName(loc.title), loc);
    byNormName.set(normalizeEntityName(loc.fileName), loc);
  }

  const childrenMap = new Map<string, LocationRecord[]>();
  const roots: LocationRecord[] = [];

  for (const loc of locations) {
    const parentLoc = loc.parent
      ? byNormName.get(normalizeEntityName(loc.parent))
      : undefined;
    if (parentLoc && parentLoc.path !== loc.path) {
      const list = childrenMap.get(parentLoc.path) ?? [];
      list.push(loc);
      childrenMap.set(parentLoc.path, list);
    } else {
      roots.push(loc);
    }
  }

  const visited = new Set<string>();
  const toNode = (loc: LocationRecord): LocationTreeNode => {
    visited.add(loc.path);
    const rawChildren = childrenMap.get(loc.path) ?? [];
    const sortedChildren = [...rawChildren].sort((a, b) =>
      a.title.localeCompare(b.title)
    );
    return {
      location: loc,
      children: sortedChildren
        .filter((child) => !visited.has(child.path))
        .map(toNode),
      residentCount: backlinksByPath[loc.path]?.residents.length ?? 0,
    };
  };

  const sortedRoots = [...roots].sort((a, b) => a.title.localeCompare(b.title));
  return sortedRoots.map(toNode);
}
