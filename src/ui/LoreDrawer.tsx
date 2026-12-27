import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Notice } from "obsidian";
import { getEntityBacklinks } from "../data/backlinks";
import type { PageMentionsResult } from "../data/sessionLayers";
import type {
  AnyEntityRecord,
  CampaignRecord,
  EntityReference,
  NpcStatus,
} from "../data/types";
import { updateEntityFrontmatter } from "../services/frontmatterWriter";
import { useHub } from "./HubContext";
import {
  EntityTypeIcon,
  IconBookOpen,
  IconCheck,
  IconClose,
  IconExternalLink,
  IconImage,
  IconLink,
  IconMapPin,
  IconPin,
  NpcStatusIcon,
} from "./icons";
import { MarkdownBody } from "./MarkdownBody";

export type LoreDrawerTab = "cited" | "inspect";

interface LoreDrawerProps {
  campaign: CampaignRecord;
  mentions: PageMentionsResult;
  inspectedEntity: AnyEntityRecord | null;
  activeTab: LoreDrawerTab;
  pinned: boolean;
  onChangeTab: (tab: LoreDrawerTab) => void;
  onTogglePin: () => void;
  onClose: () => void;
  onInspectEntity: (entity: AnyEntityRecord) => void;
  onInspectByName: (name: string) => boolean;
  onOpenLightbox: (images: string[], startIndex: number, title: string) => void;
}

export const LoreDrawer: React.FC<LoreDrawerProps> = ({
  campaign,
  mentions,
  inspectedEntity,
  activeTab,
  pinned,
  onChangeTab,
  onTogglePin,
  onClose,
  onInspectEntity,
  onInspectByName,
  onOpenLightbox,
}) => {
  const {
    app,
    index,
    t,
    refresh,
    openEntity,
    openNote,
    resolveImageSrc,
  } = useHub();

  const [quickLocation, setQuickLocation] = useState("");
  const [savingQuick, setSavingQuick] = useState(false);

  useEffect(() => {
    if (inspectedEntity && inspectedEntity.type === "npc") {
      setQuickLocation(inspectedEntity.location ?? "");
    } else {
      setQuickLocation("");
    }
  }, [inspectedEntity]);

  const campaignLocations = useMemo(
    () =>
      index.locations
        .filter((l) => l.campaignSlug === campaign.slug)
        .map((l) => l.title),
    [index.locations, campaign.slug]
  );

  const inspectedGallery = useMemo(() => {
    if (!inspectedEntity) return [];
    const urls: string[] = [];
    for (const ref of inspectedEntity.gallery) {
      const resolved = resolveImageSrc(ref, inspectedEntity.path);
      if (resolved && !urls.includes(resolved)) urls.push(resolved);
    }
    if (urls.length === 0 && inspectedEntity.cover) {
      const resolved = resolveImageSrc(
        inspectedEntity.cover,
        inspectedEntity.path
      );
      if (resolved) urls.push(resolved);
    }
    return urls;
  }, [inspectedEntity, resolveImageSrc]);

  const inspectedBacklinks = useMemo(() => {
    if (!inspectedEntity) return null;
    return getEntityBacklinks(index, inspectedEntity.path);
  }, [index, inspectedEntity]);

  const handleQuickStatusChange = useCallback(
    async (nextStatus: NpcStatus) => {
      if (!inspectedEntity) return;
      if (inspectedEntity.type !== "npc" && inspectedEntity.type !== "pc") return;
      setSavingQuick(true);
      try {
        await updateEntityFrontmatter(app, inspectedEntity.path, {
          status: nextStatus,
        });
        await refresh();
        new Notice(t("modal.savedNotice"));
      } finally {
        setSavingQuick(false);
      }
    },
    [app, inspectedEntity, refresh, t]
  );

  const handleQuickLocationSave = useCallback(async () => {
    if (!inspectedEntity || inspectedEntity.type !== "npc") return;
    if (quickLocation.trim() === (inspectedEntity.location ?? "").trim()) return;
    setSavingQuick(true);
    try {
      await updateEntityFrontmatter(app, inspectedEntity.path, {
        location: quickLocation,
      });
      await refresh();
      new Notice(t("modal.savedNotice"));
    } finally {
      setSavingQuick(false);
    }
  }, [app, inspectedEntity, quickLocation, refresh, t]);

  const handleBacklinkClick = useCallback(
    (ref: EntityReference) => {
      const target = index.byPath[ref.path];
      if (target) {
        onInspectEntity(target);
      } else {
        void openNote(ref.path);
      }
    },
    [index.byPath, onInspectEntity, openNote]
  );

  const connectionGroups = useMemo(() => {
    if (!inspectedBacklinks) return [];
    return [
      { label: t("modal.backlinks.subLocations"), items: inspectedBacklinks.subLocations },
      { label: t("modal.backlinks.residents"), items: inspectedBacklinks.residents },
      { label: t("modal.backlinks.members"), items: inspectedBacklinks.members },
      { label: t("modal.backlinks.items"), items: inspectedBacklinks.items },
      { label: t("modal.backlinks.sessions"), items: inspectedBacklinks.sessions },
      { label: t("modal.backlinks.related"), items: inspectedBacklinks.related },
    ].filter((g) => g.items.length > 0);
  }, [inspectedBacklinks, t]);

  return (
    <aside
      className={
        pinned
          ? "rvh-lore-drawer rvh-lore-drawer--pinned"
          : "rvh-lore-drawer"
      }
      aria-label={t("book.drawer.title")}
    >
      <div className="rvh-drawer-header">
        <div className="rvh-drawer-title">
          <IconBookOpen size={14} />
          <span>{t("book.drawer.title")}</span>
        </div>
        <div className="rvh-drawer-header-actions">
          <button
            type="button"
            className={
              pinned
                ? "rvh-icon-btn rvh-icon-btn--active"
                : "rvh-icon-btn"
            }
            onClick={onTogglePin}
            title={pinned ? t("book.drawer.unpin") : t("book.drawer.pin")}
            aria-label={pinned ? t("book.drawer.unpin") : t("book.drawer.pin")}
          >
            <IconPin size={14} />
          </button>
          <button
            type="button"
            className="rvh-icon-btn"
            onClick={onClose}
            title={t("book.closeDrawer")}
            aria-label={t("book.closeDrawer")}
          >
            <IconClose size={14} />
          </button>
        </div>
      </div>

      <div className="rvh-drawer-tabs">
        <button
          type="button"
          className={
            activeTab === "cited"
              ? "rvh-drawer-tab rvh-drawer-tab--active"
              : "rvh-drawer-tab"
          }
          onClick={() => onChangeTab("cited")}
        >
          <span>{t("book.drawer.citedTab")}</span>
          <span className="rvh-tab-count">{mentions.totalCount}</span>
        </button>
        <button
          type="button"
          className={
            activeTab === "inspect"
              ? "rvh-drawer-tab rvh-drawer-tab--active"
              : "rvh-drawer-tab"
          }
          onClick={() => onChangeTab("inspect")}
        >
          <span>{t("book.drawer.inspectTab")}</span>
          {inspectedEntity && (
            <span className="rvh-drawer-dot" aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="rvh-drawer-body">
        {activeTab === "cited" ? (
          mentions.groups.length === 0 ? (
            <div className="rvh-drawer-empty">
              <p>{t("book.drawer.noCitations")}</p>
              <p className="rvh-muted-copy">{t("book.drawer.selectHint")}</p>
            </div>
          ) : (
            <div className="rvh-drawer-mentions">
              {mentions.groups.map((group) => (
                <section key={group.type} className="rvh-mention-group">
                  <div className="rvh-mention-group-head">
                    <EntityTypeIcon type={group.type} size={13} />
                    <span>{t(`entityType.${group.type}`)}</span>
                    <span className="rvh-tab-count">
                      {group.entities.length}
                    </span>
                  </div>
                  <div className="rvh-mention-chips">
                    {group.entities.map((entity) => {
                      const thumb = resolveImageSrc(entity.cover, entity.path);
                      const isSelected = inspectedEntity?.path === entity.path;
                      return (
                        <button
                          key={entity.path}
                          type="button"
                          className={
                            isSelected
                              ? "rvh-mention-chip rvh-mention-chip--active"
                              : "rvh-mention-chip"
                          }
                          onClick={() => onInspectEntity(entity)}
                        >
                          {thumb ? (
                            <img
                              src={thumb}
                              alt=""
                              className="rvh-mention-thumb"
                            />
                          ) : (
                            <span className="rvh-mention-icon">
                              <EntityTypeIcon type={entity.type} size={12} />
                            </span>
                          )}
                          <span className="rvh-mention-label">
                            {entity.title}
                          </span>
                          {(entity.type === "npc" || entity.type === "pc") && (
                            <span
                              className={`rvh-status-dot rvh-status-dot--${entity.status}`}
                              title={t(`npcStatus.${entity.status}`)}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )
        ) : !inspectedEntity ? (
          <div className="rvh-drawer-empty">
            <p className="rvh-muted-copy">{t("book.drawer.selectHint")}</p>
          </div>
        ) : (
          <div className="rvh-drawer-card">
            {/* Portrait / Gallery */}
            {inspectedGallery.length > 0 && (
              <div className="rvh-drawer-portrait-wrap">
                <img
                  src={inspectedGallery[0]}
                  alt={inspectedEntity.title}
                  className="rvh-drawer-portrait"
                  onClick={() =>
                    onOpenLightbox(inspectedGallery, 0, inspectedEntity.title)
                  }
                />
                <button
                  type="button"
                  className="rvh-drawer-zoom-btn"
                  onClick={() =>
                    onOpenLightbox(inspectedGallery, 0, inspectedEntity.title)
                  }
                  title={t("action.openGallery")}
                >
                  <IconImage size={12} />
                  {inspectedGallery.length > 1 && (
                    <span>{inspectedGallery.length}</span>
                  )}
                </button>
              </div>
            )}

            {/* Header Info */}
            <div className="rvh-drawer-card-head">
              <div className="rvh-drawer-card-eyebrow">
                <EntityTypeIcon type={inspectedEntity.type} size={13} />
                <span>{t(`entityType.${inspectedEntity.type}`)}</span>
                {inspectedEntity.gmOnly && (
                  <span className="rvh-gm-pill">
                    {t("workspace.gmOnlyBadge")}
                  </span>
                )}
              </div>
              <h3 className="rvh-drawer-card-title">{inspectedEntity.title}</h3>

              <div className="rvh-drawer-badges">
                {(inspectedEntity.type === "npc" ||
                  inspectedEntity.type === "pc") && (
                  <span
                    className={`rvh-status-pill rvh-status-pill--${inspectedEntity.status}`}
                  >
                    <NpcStatusIcon status={inspectedEntity.status} size={11} />
                    <span>{t(`npcStatus.${inspectedEntity.status}`)}</span>
                  </span>
                )}

                {inspectedEntity.type === "npc" && inspectedEntity.role && (
                  <span className="rvh-subtle-pill">{inspectedEntity.role}</span>
                )}

                {inspectedEntity.type === "pc" && inspectedEntity.className && (
                  <span className="rvh-subtle-pill">
                    {inspectedEntity.className}
                    {inspectedEntity.level !== undefined
                      ? ` · ${t("party.levelShort", { level: inspectedEntity.level })}`
                      : ""}
                  </span>
                )}

                {inspectedEntity.type === "location" && (
                  <span className="rvh-subtle-pill">
                    {t(`locationType.${inspectedEntity.locationType}`)}
                  </span>
                )}

                {inspectedEntity.type === "item" && inspectedEntity.rarity && (
                  <span className="rvh-subtle-pill">{inspectedEntity.rarity}</span>
                )}

                {inspectedEntity.type === "lore" && inspectedEntity.category && (
                  <span className="rvh-subtle-pill">
                    {inspectedEntity.category}
                  </span>
                )}

                {inspectedEntity.type === "monster" && inspectedEntity.cr && (
                  <span className="rvh-subtle-pill">
                    {t("supplements.cr", { cr: inspectedEntity.cr })}
                  </span>
                )}
              </div>

              {/* Clickable relational pills */}
              <div className="rvh-drawer-links-row">
                {inspectedEntity.type === "npc" && inspectedEntity.location && (
                  <button
                    type="button"
                    className="rvh-link-pill"
                    onClick={() =>
                      onInspectByName(inspectedEntity.location ?? "")
                    }
                  >
                    <IconMapPin size={11} />
                    <span>{inspectedEntity.location}</span>
                  </button>
                )}

                {inspectedEntity.type === "location" &&
                  inspectedEntity.parent && (
                    <button
                      type="button"
                      className="rvh-link-pill"
                      onClick={() =>
                        onInspectByName(inspectedEntity.parent ?? "")
                      }
                    >
                      <IconMapPin size={11} />
                      <span>{inspectedEntity.parent}</span>
                    </button>
                  )}

                {inspectedEntity.type === "item" && inspectedEntity.holder && (
                  <button
                    type="button"
                    className="rvh-link-pill"
                    onClick={() =>
                      onInspectByName(inspectedEntity.holder ?? "")
                    }
                  >
                    <span>{inspectedEntity.holder}</span>
                  </button>
                )}

                {(inspectedEntity.type === "npc" ||
                  inspectedEntity.type === "pc") &&
                  inspectedEntity.factions.map((fac) => (
                    <button
                      key={fac}
                      type="button"
                      className="rvh-link-pill"
                      onClick={() => onInspectByName(fac)}
                    >
                      {fac}
                    </button>
                  ))}
              </div>
            </div>

            {/* Inline Quick Edit (Status / Location) */}
            {(inspectedEntity.type === "npc" ||
              inspectedEntity.type === "pc") && (
              <div className="rvh-drawer-quick-edit">
                <div className="rvh-drawer-section-label">
                  {t("book.drawer.quickEdit")}
                </div>
                <div className="rvh-quick-edit-row">
                  <select
                    className="rvh-select rvh-select--sm"
                    value={inspectedEntity.status}
                    disabled={savingQuick}
                    aria-label={t("modal.field.status")}
                    onChange={(e) =>
                      void handleQuickStatusChange(e.target.value as NpcStatus)
                    }
                  >
                    <option value="alive">{t("npcStatus.alive")}</option>
                    <option value="dead">{t("npcStatus.dead")}</option>
                    <option value="missing">{t("npcStatus.missing")}</option>
                    <option value="deity">{t("npcStatus.deity")}</option>
                    <option value="unknown">{t("npcStatus.unknown")}</option>
                  </select>

                  {inspectedEntity.type === "npc" && (
                    <div className="rvh-quick-loc-wrap">
                      <input
                        type="text"
                        list="rvh-drawer-locations"
                        className="rvh-input-sm"
                        value={quickLocation}
                        disabled={savingQuick}
                        placeholder={t("modal.field.location")}
                        onChange={(e) => setQuickLocation(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleQuickLocationSave();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="rvh-icon-btn rvh-icon-btn--sm"
                        disabled={savingQuick}
                        onClick={() => void handleQuickLocationSave()}
                        title={t("action.save")}
                        aria-label={t("action.save")}
                      >
                        <IconCheck size={12} />
                      </button>
                      <datalist id="rvh-drawer-locations">
                        {campaignLocations.map((loc) => (
                          <option key={loc} value={loc} />
                        ))}
                      </datalist>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Rendered Body Preview */}
            <div className="rvh-drawer-markdown-wrap">
              {inspectedEntity.rawBody.trim() ? (
                <MarkdownBody
                  markdown={inspectedEntity.rawBody}
                  sourcePath={inspectedEntity.path}
                  className="rvh-drawer-markdown"
                  onInternalLinkClick={onInspectByName}
                />
              ) : (
                <p className="rvh-muted-copy">{t("modal.emptyBody")}</p>
              )}
            </div>

            {/* Automatic Visual Backlinks */}
            {connectionGroups.length > 0 && (
              <div className="rvh-drawer-backlinks">
                <div className="rvh-drawer-section-label">
                  <IconLink size={12} />
                  <span>{t("modal.connections")}</span>
                </div>
                {connectionGroups.map((group) => (
                  <div key={group.label} className="rvh-drawer-bl-group">
                    <span className="rvh-drawer-bl-label">{group.label}</span>
                    <div className="rvh-pill-wrap">
                      {group.items.map((ref) => (
                        <button
                          key={ref.path}
                          type="button"
                          className="rvh-mini-chip rvh-mini-chip--clickable"
                          onClick={() => handleBacklinkClick(ref)}
                        >
                          <EntityTypeIcon type={ref.type} size={11} />
                          <span>{ref.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Footer Actions */}
            <div className="rvh-drawer-card-actions">
              <button
                type="button"
                className="rvh-btn rvh-btn--secondary rvh-btn--sm"
                onClick={() => openEntity(inspectedEntity)}
              >
                <span>{t("book.drawer.openModal")}</span>
              </button>
              <button
                type="button"
                className="rvh-btn rvh-btn--primary rvh-btn--sm"
                onClick={() => void openNote(inspectedEntity.path)}
              >
                <IconExternalLink size={12} />
                <span>{t("action.openNote")}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
