import React, { useMemo } from "react";
import { buildLocationTree, type LocationTreeNode } from "../data/backlinks";
import type {
  AnyEntityRecord,
  LocationRecord,
  NpcRecord,
  ViewMode,
} from "../data/types";
import { formatDisplayDate, type ResolvedLanguage } from "../i18n/index";
import { useHub } from "./HubContext";
import {
  EntityTypeIcon,
  IconLink,
  IconMapPin,
  IconUsers,
  NpcStatusIcon,
} from "./icons";

export type NpcGroupMode = "none" | "city" | "status";

interface EntityCardProps {
  entity: AnyEntityRecord;
  viewMode: ViewMode;
  coverSrc?: string;
  connectionCount: number;
  memberCount: number;
  onSelect: (entity: AnyEntityRecord) => void;
}

function getEntitySubtitle(
  entity: AnyEntityRecord,
  t: (
    key: "party.levelShort" | "supplements.cr",
    params?: Record<string, string | number>
  ) => string,
  lang: ResolvedLanguage
): string {
  switch (entity.type) {
    case "npc":
      return [entity.role, entity.location].filter(Boolean).join(" · ");
    case "pc":
      return [
        entity.className,
        entity.level !== undefined
          ? t("party.levelShort", { level: entity.level })
          : undefined,
        entity.player,
      ]
        .filter(Boolean)
        .join(" · ");
    case "location":
      return entity.parent || "";
    case "lore":
      return entity.category || "";
    case "item":
      return [entity.rarity, entity.holder].filter(Boolean).join(" · ");
    case "monster":
      return [
        entity.creatureType,
        entity.cr ? t("supplements.cr", { cr: entity.cr }) : undefined,
      ]
        .filter(Boolean)
        .join(" · ");
    case "session":
      return [
        entity.act,
        entity.date ? formatDisplayDate(entity.date, lang) : undefined,
      ]
        .filter(Boolean)
        .join(" · ");
    case "campaign":
      return [entity.system, entity.setting].filter(Boolean).join(" · ");
  }
}

export const EntityCard = React.memo<EntityCardProps>(
  ({ entity, viewMode, coverSrc, connectionCount, memberCount, onSelect }) => {
    const { lang, t } = useHub();
    const subtitle = getEntitySubtitle(entity, t, lang);
    const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelect(entity);
      }
    };

    if (viewMode === "list") {
      return (
        <article
          role="button"
          tabIndex={0}
          className="rvh-entity-row"
          onClick={() => onSelect(entity)}
          onKeyDown={handleKeyDown}
        >
          <div className="rvh-entity-row-thumb">
            {coverSrc ? (
              <img src={coverSrc} alt={entity.title} />
            ) : (
              <EntityTypeIcon type={entity.type} size={16} />
            )}
          </div>
          <div className="rvh-entity-row-main">
            <span className="rvh-entity-row-title">{entity.title}</span>
            {subtitle && (
              <span className="rvh-entity-row-sub">{subtitle}</span>
            )}
          </div>
          <div className="rvh-entity-row-badges">
            {entity.type === "npc" && (
              <span
                className={`rvh-status-pill rvh-status-pill--${entity.status}`}
              >
                <NpcStatusIcon status={entity.status} size={11} />
                <span>{t(`npcStatus.${entity.status}`)}</span>
              </span>
            )}
            {entity.type === "lore" && connectionCount > 0 && (
              <span className="rvh-mini-chip">
                <IconLink size={11} />
                <span>
                  {t("card.connectionsCount", { count: connectionCount })}
                </span>
              </span>
            )}
            {entity.type === "pc" && entity.isMine && (
              <span className="rvh-mine-pill">{t("characters.mineBadge")}</span>
            )}
            {entity.type === "location" && (
              <span className="rvh-subtle-pill">
                {t(`locationType.${entity.locationType}`)}
              </span>
            )}
            {entity.gmOnly && (
              <span className="rvh-gm-pill">{t("workspace.gmOnlyBadge")}</span>
            )}
          </div>
        </article>
      );
    }

    // Dedicated Rich Editorial Lore/Faction Card (both in poster and cards view)
    if (entity.type === "lore") {
      return (
        <article
          role="button"
          tabIndex={0}
          className="rvh-lore-rich-card"
          onClick={() => onSelect(entity)}
          onKeyDown={handleKeyDown}
        >
          <div className="rvh-lore-rich-body">
            <div className="rvh-lore-rich-head">
              <div className="rvh-lore-rich-title-wrap">
                <span className="rvh-entity-card-title">{entity.title}</span>
                {entity.category && (
                  <span className="rvh-subtle-pill">{entity.category}</span>
                )}
              </div>
              {entity.gmOnly && (
                <span className="rvh-gm-pill">
                  {t("workspace.gmOnlyBadge")}
                </span>
              )}
            </div>

            {entity.bodyExcerpt && (
              <p className="rvh-lore-rich-excerpt">{entity.bodyExcerpt}</p>
            )}

            <div className="rvh-lore-rich-footer">
              {memberCount > 0 && (
                <span className="rvh-mini-chip">
                  <IconUsers size={11} />
                  <span>{memberCount}</span>
                </span>
              )}
              <span className="rvh-mini-chip">
                <IconLink size={11} />
                <span>
                  {t("card.connectionsCount", { count: connectionCount })}
                </span>
              </span>
              {entity.related.slice(0, 2).map((rel) => (
                <span key={rel} className="rvh-tag-pill">
                  {rel}
                </span>
              ))}
            </div>
          </div>

          <div className="rvh-lore-rich-thumb">
            {coverSrc ? (
              <img src={coverSrc} alt={entity.title} />
            ) : (
              <div className="rvh-entity-fallback-art">
                <EntityTypeIcon type="lore" size={26} />
              </div>
            )}
          </div>
        </article>
      );
    }

    if (viewMode === "cards") {
      return (
        <article
          role="button"
          tabIndex={0}
          className="rvh-entity-hcard"
          onClick={() => onSelect(entity)}
          onKeyDown={handleKeyDown}
        >
          <div className="rvh-entity-hcard-media">
            {coverSrc ? (
              <img src={coverSrc} alt={entity.title} />
            ) : (
              <div className="rvh-entity-fallback-art">
                <EntityTypeIcon type={entity.type} size={26} />
              </div>
            )}
          </div>
          <div className="rvh-entity-hcard-body">
            <div className="rvh-entity-hcard-top">
              <span className="rvh-entity-card-title">{entity.title}</span>
              {entity.type === "npc" && (
                <span
                  className={`rvh-status-pill rvh-status-pill--${entity.status}`}
                >
                  <NpcStatusIcon status={entity.status} size={11} />
                  <span>{t(`npcStatus.${entity.status}`)}</span>
                </span>
              )}
            </div>
            {subtitle && (
              <span className="rvh-entity-card-sub">{subtitle}</span>
            )}
            {entity.bodyExcerpt && (
              <p className="rvh-entity-card-excerpt rvh-entity-card-excerpt--3">
                {entity.bodyExcerpt}
              </p>
            )}
            <div className="rvh-entity-card-footer">
              {entity.type === "npc" && entity.location && (
                <span className="rvh-mini-chip">
                  <IconMapPin size={10} />
                  <span>{entity.location}</span>
                </span>
              )}
              {entity.type === "npc" &&
                entity.factions.slice(0, 2).map((fac) => (
                  <span key={fac} className="rvh-mini-chip">
                    {fac}
                  </span>
                ))}
              {entity.type === "pc" && entity.isMine && (
                <span className="rvh-mine-pill">
                  {t("characters.mineBadge")}
                </span>
              )}
              {entity.type === "pc" &&
                (entity.combat || entity.sheetSummary?.hpMax !== undefined) && (
                  <span className="rvh-mini-chip">
                    {t("party.hp")}{" "}
                    {entity.combat
                      ? `${entity.combat.hp}/${entity.combat.maxHp}`
                      : `${entity.sheetSummary?.hpCurrent ?? entity.sheetSummary?.hpMax}/${entity.sheetSummary?.hpMax}`}
                    {(entity.combat?.ac ?? entity.sheetSummary?.ac) !==
                    undefined
                      ? ` · ${t("party.ac")} ${entity.combat?.ac ?? entity.sheetSummary?.ac}`
                      : ""}
                  </span>
                )}
              {entity.gmOnly && (
                <span className="rvh-gm-pill">
                  {t("workspace.gmOnlyBadge")}
                </span>
              )}
            </div>
          </div>
        </article>
      );
    }

    // Default: Poster 2:3 editorial card (enriched with excerpt + affiliation + location for NPCs!)
    return (
      <article
        role="button"
        tabIndex={0}
        className={
          entity.type === "npc"
            ? "rvh-entity-poster rvh-entity-poster--npc"
            : "rvh-entity-poster"
        }
        onClick={() => onSelect(entity)}
        onKeyDown={handleKeyDown}
      >
        <div className="rvh-entity-poster-art">
          {coverSrc ? (
            <img src={coverSrc} alt={entity.title} />
          ) : (
            <div className="rvh-entity-fallback-art rvh-entity-fallback-art--poster">
              <EntityTypeIcon type={entity.type} size={32} />
              <span className="rvh-fallback-monogram">
                {entity.title.slice(0, 2).toUpperCase()}
              </span>
            </div>
          )}
          <div className="rvh-poster-top-badges">
            {entity.type === "npc" && (
              <span
                className={`rvh-status-pill rvh-status-pill--${entity.status}`}
              >
                <NpcStatusIcon status={entity.status} size={11} />
                <span>{t(`npcStatus.${entity.status}`)}</span>
              </span>
            )}
            {entity.type === "pc" && entity.isMine && (
              <span className="rvh-mine-pill">{t("characters.mineBadge")}</span>
            )}
            {entity.type === "location" && (
              <span className="rvh-subtle-pill rvh-subtle-pill--solid">
                {t(`locationType.${entity.locationType}`)}
              </span>
            )}
            {entity.type === "monster" && entity.cr && (
              <span className="rvh-subtle-pill rvh-subtle-pill--solid">
                {t("supplements.cr", { cr: entity.cr })}
              </span>
            )}
            {entity.gmOnly && (
              <span className="rvh-gm-pill">{t("workspace.gmOnlyBadge")}</span>
            )}
          </div>
        </div>
        <div className="rvh-entity-poster-info">
          <span className="rvh-entity-card-title">{entity.title}</span>
          {entity.type === "npc" ? (
            <>
              {entity.role && (
                <span className="rvh-entity-card-sub">{entity.role}</span>
              )}
              {entity.bodyExcerpt && (
                <p className="rvh-poster-excerpt">{entity.bodyExcerpt}</p>
              )}
              <div className="rvh-poster-meta-chips">
                {entity.location && (
                  <span className="rvh-mini-chip">
                    <IconMapPin size={10} />
                    <span>{entity.location}</span>
                  </span>
                )}
                {entity.factions.slice(0, 2).map((fac) => (
                  <span key={fac} className="rvh-mini-chip rvh-mini-chip--accent">
                    {fac}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <>
              {subtitle && (
                <span className="rvh-entity-card-sub">{subtitle}</span>
              )}
              {entity.bodyExcerpt && (
                <p className="rvh-poster-excerpt rvh-poster-excerpt--2">
                  {entity.bodyExcerpt}
                </p>
              )}
            </>
          )}
        </div>
      </article>
    );
  }
);

interface EntityGridProps {
  entities: AnyEntityRecord[];
  viewMode: ViewMode;
  cardWidth: number;
  npcGroupMode?: NpcGroupMode;
  locationTreeMode?: boolean;
  onSelect: (entity: AnyEntityRecord) => void;
  emptyMessage: string;
}

const LocationTreeBranch: React.FC<{
  node: LocationTreeNode;
  depth: number;
  onSelect: (entity: AnyEntityRecord) => void;
}> = ({ node, depth, onSelect }) => {
  const { t, resolveImageSrc } = useHub();
  const coverSrc = resolveImageSrc(node.location.cover, node.location.path);

  return (
    <div
      className="rvh-tree-branch"
      style={{
        marginLeft: depth > 0 ? `${Math.min(depth, 4) * 20}px` : undefined,
      }}
    >
      <article
        role="button"
        tabIndex={0}
        className="rvh-tree-node"
        onClick={() => onSelect(node.location)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(node.location);
          }
        }}
      >
        <div className="rvh-tree-thumb">
          {coverSrc ? (
            <img src={coverSrc} alt={node.location.title} loading="lazy" />
          ) : (
            <IconMapPin size={16} />
          )}
        </div>
        <div className="rvh-tree-info">
          <div className="rvh-tree-title-row">
            <span className="rvh-tree-title">{node.location.title}</span>
            <span className="rvh-subtle-pill">
              {t(`locationType.${node.location.locationType}`)}
            </span>
          </div>
          {node.location.bodyExcerpt && (
            <p className="rvh-tree-excerpt">{node.location.bodyExcerpt}</p>
          )}
        </div>
        <div className="rvh-tree-metrics">
          {node.residentCount > 0 && (
            <span className="rvh-mini-chip">
              <IconUsers size={12} />
              <span>{node.residentCount}</span>
            </span>
          )}
          {node.children.length > 0 && (
            <span className="rvh-mini-chip">
              <IconMapPin size={12} />
              <span>{node.children.length}</span>
            </span>
          )}
        </div>
      </article>
      {node.children.length > 0 && (
        <div className="rvh-tree-children">
          {node.children.map((child) => (
            <LocationTreeBranch
              key={child.location.path}
              node={child}
              depth={depth + 1}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const EntityGrid = React.memo<EntityGridProps>(
  ({
    entities,
    viewMode,
    cardWidth,
    npcGroupMode = "none",
    locationTreeMode = false,
    onSelect,
    emptyMessage,
  }) => {
    const { index, t, resolveImageSrc } = useHub();

    const gridStyle = useMemo(
      () =>
        ({
          "--rvh-card-width": `${cardWidth}px`,
        }) as React.CSSProperties,
      [cardWidth]
    );

    const locationTree = useMemo(() => {
      if (!locationTreeMode) return [];
      const locs = entities.filter(
        (e): e is LocationRecord => e.type === "location"
      );
      return buildLocationTree(locs, index.backlinksByPath);
    }, [locationTreeMode, entities, index.backlinksByPath]);

    const groupedNpcs = useMemo(() => {
      if (npcGroupMode === "none") return null;
      const npcs = entities.filter((e): e is NpcRecord => e.type === "npc");
      if (npcs.length === 0) return null;

      const map = new Map<string, NpcRecord[]>();
      for (const npc of npcs) {
        const key =
          npcGroupMode === "city"
            ? npc.location || t("workspace.unassignedCity")
            : t(`npcStatus.${npc.status}`);
        const bucket = map.get(key) ?? [];
        bucket.push(npc);
        map.set(key, bucket);
      }

      return Array.from(map.entries()).sort(([a], [b]) => {
        if (a === t("workspace.unassignedCity")) return 1;
        if (b === t("workspace.unassignedCity")) return -1;
        return a.localeCompare(b);
      });
    }, [npcGroupMode, entities, t]);

    if (entities.length === 0) {
      return <div className="rvh-empty-state-box">{emptyMessage}</div>;
    }

    if (locationTreeMode && locationTree.length > 0) {
      return (
        <div className="rvh-location-tree">
          {locationTree.map((node) => (
            <LocationTreeBranch
              key={node.location.path}
              node={node}
              depth={0}
              onSelect={onSelect}
            />
          ))}
        </div>
      );
    }

    const isLoreCollection =
      viewMode !== "list" &&
      entities.length > 0 &&
      entities.every((e) => e.type === "lore");

    const renderCollection = (items: AnyEntityRecord[]) => (
      <div
        className={
          isLoreCollection
            ? "rvh-entity-grid rvh-entity-grid--lore"
            : `rvh-entity-grid rvh-entity-grid--${viewMode}`
        }
        style={gridStyle}
      >
        {items.map((entity) => {
          const bl = index.backlinksByPath[entity.path];
          const memberCount = bl ? bl.members.length : 0;
          const connectionCount = bl
            ? bl.residents.length +
              bl.subLocations.length +
              bl.members.length +
              bl.items.length +
              bl.sessions.length +
              bl.related.length
            : 0;
          return (
            <EntityCard
              key={entity.path}
              entity={entity}
              viewMode={viewMode}
              coverSrc={resolveImageSrc(entity.cover, entity.path)}
              connectionCount={connectionCount}
              memberCount={memberCount}
              onSelect={onSelect}
            />
          );
        })}
      </div>
    );

    if (groupedNpcs) {
      return (
        <div className="rvh-grouped-sections">
          {groupedNpcs.map(([groupName, groupItems]) => (
            <section key={groupName} className="rvh-group-block">
              <div className="rvh-group-header">
                <h3>{groupName}</h3>
                <span className="rvh-group-count">{groupItems.length}</span>
              </div>
              {renderCollection(groupItems)}
            </section>
          ))}
        </div>
      );
    }

    return renderCollection(entities);
  }
);
