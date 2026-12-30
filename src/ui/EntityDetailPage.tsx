import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Notice } from "obsidian";
import { getEntityBacklinks } from "../data/backlinks";
import { buildCampaignThemeVars } from "../data/themes";
import { formatDisplayDate } from "../i18n/index";
import type {
  AnyEntityRecord,
  EntityReference,
  LocationType,
  NpcStatus,
} from "../data/types";
import {
  updateEntityFrontmatter,
  type SafeFrontmatterPatch,
} from "../services/frontmatterWriter";
import { useHub } from "./HubContext";
import {
  EntityTypeIcon,
  IconArrowLeft,
  IconEdit,
  IconExternalLink,
  IconImage,
  IconLink,
  IconShield,
  NpcStatusIcon,
} from "./icons";
import { Lightbox } from "./Lightbox";
import { MarkdownBody } from "./MarkdownBody";

export interface EntityDetailPageProps {
  entity: AnyEntityRecord;
  campaignAccent?: string;
  backLabel: string;
  previousTitle?: string;
  onBack: () => void;
  onBackToRoot: () => void;
}

interface EditDraft {
  title: string;
  status: string;
  role: string;
  location: string;
  factions: string;
  holder: string;
  rarity: string;
  category: string;
  locationType: LocationType;
  parent: string;
  player: string;
  className: string;
  level: string;
  isMine: boolean;
  system: string;
  cr: string;
  creatureType: string;
  date: string;
  number: string;
  act: string;
  chapter: string;
  gmOnly: boolean;
  cover: string;
  tags: string;
  accent: string;
  setting: string;
}

function buildDraft(entity: AnyEntityRecord): EditDraft {
  return {
    title: entity.title,
    status:
      entity.type === "npc" || entity.type === "pc" || entity.type === "campaign"
        ? entity.status
        : "alive",
    role: entity.type === "npc" ? entity.role ?? "" : "",
    location: entity.type === "npc" ? entity.location ?? "" : "",
    factions:
      entity.type === "npc" || entity.type === "pc"
        ? entity.factions.join(", ")
        : "",
    holder: entity.type === "item" ? entity.holder ?? "" : "",
    rarity: entity.type === "item" ? entity.rarity ?? "" : "",
    category:
      entity.type === "item" || entity.type === "lore"
        ? entity.category ?? ""
        : "",
    locationType: entity.type === "location" ? entity.locationType : "building",
    parent: entity.type === "location" ? entity.parent ?? "" : "",
    player: entity.type === "pc" ? entity.player ?? "" : "",
    className: entity.type === "pc" ? entity.className ?? "" : "",
    level:
      entity.type === "pc" && entity.level !== undefined
        ? String(entity.level)
        : "",
    isMine: entity.type === "pc" ? entity.isMine : false,
    system:
      entity.type === "campaign" || entity.type === "monster"
        ? entity.system ?? ""
        : "",
    cr: entity.type === "monster" ? entity.cr ?? "" : "",
    creatureType: entity.type === "monster" ? entity.creatureType ?? "" : "",
    date: entity.type === "session" ? entity.date ?? "" : "",
    number:
      entity.type === "session" && entity.number > 0
        ? String(entity.number)
        : "",
    act: entity.type === "session" ? entity.act ?? "" : "",
    chapter: entity.type === "session" ? entity.chapter ?? "" : "",
    gmOnly: entity.gmOnly,
    cover: entity.cover ?? "",
    tags: entity.tags.join(", "),
    accent: entity.type === "campaign" ? entity.accent ?? "" : "",
    setting: entity.type === "campaign" ? entity.setting ?? "" : "",
  };
}

export const EntityDetailPage: React.FC<EntityDetailPageProps> = ({
  entity,
  campaignAccent,
  backLabel,
  previousTitle,
  onBack,
  onBackToRoot,
}) => {
  const {
    app,
    plugin,
    index,
    settings,
    lang,
    isDark,
    t,
    refresh,
    openNote,
    resolveImageSrc,
    openEntityByPath,
    openEntityByName,
  } = useHub();

  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<EditDraft>(() => buildDraft(entity));
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    setDraft(buildDraft(entity));
    setActiveImageIdx(0);
    setLightboxOpen(false);
  }, [entity]);

  const galleryUrls = useMemo(() => {
    const urls: string[] = [];
    for (const ref of entity.gallery) {
      const resolved = resolveImageSrc(ref, entity.path);
      if (resolved) urls.push(resolved);
    }
    if (urls.length === 0 && entity.cover) {
      const resolved = resolveImageSrc(entity.cover, entity.path);
      if (resolved) urls.push(resolved);
    }
    return urls;
  }, [entity.gallery, entity.cover, entity.path, resolveImageSrc]);

  const backlinks = useMemo(
    () => getEntityBacklinks(index, entity.path),
    [index, entity.path]
  );

  const campaignLocations = useMemo(
    () =>
      index.locations
        .filter((l) => !entity.campaignSlug || l.campaignSlug === entity.campaignSlug)
        .map((l) => l.title),
    [index.locations, entity.campaignSlug]
  );

  const campaignFactions = useMemo(
    () =>
      index.lore
        .filter((l) => !entity.campaignSlug || l.campaignSlug === entity.campaignSlug)
        .map((l) => l.title),
    [index.lore, entity.campaignSlug]
  );

  const campaignHolders = useMemo(() => {
    const names = new Set<string>();
    for (const pc of index.pcs) {
      if (!entity.campaignSlug || pc.campaignSlug === entity.campaignSlug) {
        names.add(pc.title);
      }
    }
    for (const npc of index.npcs) {
      if (!entity.campaignSlug || npc.campaignSlug === entity.campaignSlug) {
        names.add(npc.title);
      }
    }
    for (const loc of index.locations) {
      if (!entity.campaignSlug || loc.campaignSlug === entity.campaignSlug) {
        names.add(loc.title);
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [index.pcs, index.npcs, index.locations, entity.campaignSlug]);

  const themeStyle = useMemo(
    () =>
      buildCampaignThemeVars(
        campaignAccent,
        settings.dynamicCampaignTheme,
        isDark
      ) as React.CSSProperties,
    [campaignAccent, settings.dynamicCampaignTheme, isDark]
  );

  const handleSave = useCallback(async () => {
    setSaving(true);
    try {
      const parseCsv = (str: string): string[] =>
        str
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0);

      const patch: SafeFrontmatterPatch = {
        title: draft.title.trim() || entity.title,
        cover: draft.cover,
        gm_only: draft.gmOnly,
        tags: parseCsv(draft.tags),
      };

      if (entity.type === "npc") {
        patch.status = draft.status;
        patch.role = draft.role;
        patch.location = draft.location;
        patch.factions = parseCsv(draft.factions);
      } else if (entity.type === "pc") {
        patch.player = draft.player;
        patch.class = draft.className;
        patch.level = draft.level ? Number(draft.level) : undefined;
        patch.status = draft.status;
        patch.factions = parseCsv(draft.factions);
        patch.is_mine = draft.isMine;
      } else if (entity.type === "location") {
        patch.location_type = draft.locationType;
        patch.parent = draft.parent;
      } else if (entity.type === "lore") {
        patch.category = draft.category;
      } else if (entity.type === "item") {
        patch.holder = draft.holder;
        patch.rarity = draft.rarity;
        patch.category = draft.category;
      } else if (entity.type === "monster") {
        patch.system = draft.system;
        patch.cr = draft.cr;
        patch.creature_type = draft.creatureType;
      } else if (entity.type === "session") {
        patch.date = draft.date;
        patch.number = draft.number ? Number(draft.number) : undefined;
        patch.act = draft.act;
        patch.chapter = draft.chapter;
      } else if (entity.type === "campaign") {
        patch.system = draft.system;
        patch.status = draft.status;
        patch.setting = draft.setting;
        patch.accent = draft.accent;
      }

      await updateEntityFrontmatter(app, entity.path, patch);
      await refresh();
      setIsEditing(false);
      new Notice(t("modal.savedNotice"));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      new Notice(t("create.errorGeneric", { message }));
    } finally {
      setSaving(false);
    }
  }, [app, draft, entity, refresh, t]);

  const handleChipClick = useCallback(
    (ref: EntityReference) => {
      if (!openEntityByPath(ref.path)) {
        void openNote(ref.path);
      }
    },
    [openEntityByPath, openNote]
  );

  const handleLinkBadgeClick = useCallback(
    (name: string) => {
      openEntityByName(name, entity.campaignSlug);
    },
    [openEntityByName, entity.campaignSlug]
  );

  const connectionGroups: { label: string; items: EntityReference[] }[] = [
    { label: t("modal.backlinks.subLocations"), items: backlinks.subLocations },
    { label: t("modal.backlinks.residents"), items: backlinks.residents },
    { label: t("modal.backlinks.members"), items: backlinks.members },
    { label: t("modal.backlinks.items"), items: backlinks.items },
    { label: t("modal.backlinks.sessions"), items: backlinks.sessions },
    { label: t("modal.backlinks.related"), items: backlinks.related },
  ].filter((g) => g.items.length > 0);

  const currentHeroImg = galleryUrls[activeImageIdx] ?? galleryUrls[0];

  return (
    <div className="rvh-detail-page" style={themeStyle}>
      <div className="rvh-detail-accent-line" />

      {/* Breadcrumb + Action Bar */}
      <header className="rvh-detail-topbar">
        <div className="rvh-detail-breadcrumbs">
          <button
            type="button"
            className="rvh-back-link"
            onClick={onBack}
          >
            <IconArrowLeft size={14} />
            <span>
              {previousTitle
                ? t("detail.backPrevious", { title: previousTitle })
                : t("detail.backTo", { label: backLabel })}
            </span>
          </button>

          {previousTitle && (
            <>
              <span className="rvh-breadcrumb-sep">·</span>
              <button
                type="button"
                className="rvh-detail-root-link"
                onClick={onBackToRoot}
              >
                {backLabel}
              </button>
            </>
          )}

          <span className="rvh-breadcrumb-sep">›</span>
          <span className="rvh-detail-eyebrow">
            <EntityTypeIcon type={entity.type} size={14} />
            <span>{t(`entityType.${entity.type}`)}</span>
          </span>
          <span className="rvh-mode-pill">
            {isEditing ? t("modal.editingHint") : t("modal.lockedHint")}
          </span>
        </div>

        <div className="rvh-detail-actions">
          {entity.type === "pc" && (
            <button
              type="button"
              className="rvh-btn rvh-btn--ghost"
              onClick={() => void plugin.activateCharacterPane(entity.path)}
            >
              <IconShield size={14} />
              <span>{t("charPane.title")}</span>
            </button>
          )}
          {!isEditing ? (
            <button
              type="button"
              className="rvh-btn rvh-btn--ghost"
              onClick={() => setIsEditing(true)}
            >
              <IconEdit size={14} />
              <span>{t("action.edit")}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                className="rvh-btn rvh-btn--ghost"
                onClick={() => {
                  setDraft(buildDraft(entity));
                  setIsEditing(false);
                }}
                disabled={saving}
              >
                {t("action.cancel")}
              </button>
              <button
                type="button"
                className="rvh-btn rvh-btn--primary"
                onClick={() => void handleSave()}
                disabled={saving}
              >
                {t("action.save")}
              </button>
            </>
          )}
          <button
            type="button"
            className="rvh-btn rvh-btn--secondary"
            onClick={() => void openNote(entity.path)}
          >
            <IconExternalLink size={14} />
            <span>{t("action.openNote")}</span>
          </button>
        </div>
      </header>

      {/* Spacious 2-Column Editorial Studio Body */}
      <div className="rvh-detail-body rvh-studio-layout">
        {/* Left Column: Portrait + Gallery + Metadata Card */}
        <aside className="rvh-studio-media">
          {currentHeroImg ? (
            <div className="rvh-studio-cover-wrap">
              <img
                src={currentHeroImg}
                alt={entity.title}
                className="rvh-studio-cover"
                onClick={() => setLightboxOpen(true)}
              />
              <button
                type="button"
                className="rvh-studio-zoom-btn"
                onClick={() => setLightboxOpen(true)}
              >
                <IconImage size={13} />
                <span>
                  {galleryUrls.length > 1
                    ? `${t("modal.gallery")} (${galleryUrls.length})`
                    : t("action.openGallery")}
                </span>
              </button>
            </div>
          ) : (
            <div className="rvh-studio-cover-placeholder">
              <EntityTypeIcon type={entity.type} size={42} />
              <span>{entity.title}</span>
            </div>
          )}

          {galleryUrls.length > 1 && (
            <div className="rvh-studio-thumbs">
              {galleryUrls.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  className={
                    idx === activeImageIdx
                      ? "rvh-studio-thumb rvh-studio-thumb--active"
                      : "rvh-studio-thumb"
                  }
                  onClick={() => setActiveImageIdx(idx)}
                >
                  <img src={url} alt="" />
                </button>
              ))}
            </div>
          )}

          {/* Key Metadata Summary Card */}
          <div className="rvh-studio-meta-card">
            {(entity.type === "npc" || entity.type === "pc") && (
              <div className="rvh-meta-row">
                <span className="rvh-meta-label">{t("modal.field.status")}</span>
                <span
                  className={`rvh-status-pill rvh-status-pill--${entity.status}`}
                >
                  <NpcStatusIcon status={entity.status} size={12} />
                  <span>{t(`npcStatus.${entity.status}`)}</span>
                </span>
              </div>
            )}

            {entity.type === "npc" && entity.role && (
              <div className="rvh-meta-row">
                <span className="rvh-meta-label">{t("modal.field.role")}</span>
                <span className="rvh-meta-value">{entity.role}</span>
              </div>
            )}

            {entity.type === "npc" && entity.location && (
              <div className="rvh-meta-row">
                <span className="rvh-meta-label">{t("modal.field.location")}</span>
                <button
                  type="button"
                  className="rvh-link-pill"
                  onClick={() => handleLinkBadgeClick(entity.location ?? "")}
                >
                  {entity.location}
                </button>
              </div>
            )}

            {entity.type === "location" && (
              <>
                <div className="rvh-meta-row">
                  <span className="rvh-meta-label">
                    {t("modal.field.locationType")}
                  </span>
                  <span className="rvh-meta-value">
                    {t(`locationType.${entity.locationType}`)}
                  </span>
                </div>
                {entity.parent && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.parent")}
                    </span>
                    <button
                      type="button"
                      className="rvh-link-pill"
                      onClick={() => handleLinkBadgeClick(entity.parent ?? "")}
                    >
                      {entity.parent}
                    </button>
                  </div>
                )}
              </>
            )}

            {entity.type === "item" && (
              <>
                {entity.holder && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.holder")}
                    </span>
                    <button
                      type="button"
                      className="rvh-link-pill"
                      onClick={() => handleLinkBadgeClick(entity.holder ?? "")}
                    >
                      {entity.holder}
                    </button>
                  </div>
                )}
                {entity.rarity && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.rarity")}
                    </span>
                    <span className="rvh-meta-value">{entity.rarity}</span>
                  </div>
                )}
                {entity.category && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.category")}
                    </span>
                    <span className="rvh-meta-value">{entity.category}</span>
                  </div>
                )}
              </>
            )}

            {entity.type === "lore" && entity.category && (
              <div className="rvh-meta-row">
                <span className="rvh-meta-label">
                  {t("modal.field.category")}
                </span>
                <span className="rvh-meta-value">{entity.category}</span>
              </div>
            )}

            {entity.type === "pc" && (
              <>
                {entity.className && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.class")}
                    </span>
                    <span className="rvh-meta-value">{entity.className}</span>
                  </div>
                )}
                {entity.level !== undefined && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.level")}
                    </span>
                    <span className="rvh-meta-value">{entity.level}</span>
                  </div>
                )}
                {entity.player && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.player")}
                    </span>
                    <span className="rvh-meta-value">{entity.player}</span>
                  </div>
                )}
                {(entity.combat || entity.sheetSummary) && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">{t("party.hp")}</span>
                    <span className="rvh-meta-value">
                      {entity.combat
                        ? `${entity.combat.hp}/${entity.combat.maxHp}${
                            entity.combat.ac !== undefined
                              ? ` · ${t("party.ac")} ${entity.combat.ac}`
                              : ""
                          }`
                        : entity.sheetSummary?.hpMax !== undefined
                        ? `${entity.sheetSummary.hpCurrent ?? entity.sheetSummary.hpMax}/${entity.sheetSummary.hpMax}${
                            entity.sheetSummary.ac !== undefined
                              ? ` · ${t("party.ac")} ${entity.sheetSummary.ac}`
                              : ""
                          }`
                        : "—"}
                    </span>
                  </div>
                )}
              </>
            )}

            {entity.type === "monster" && (
              <>
                {entity.cr && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">{t("modal.field.cr")}</span>
                    <span className="rvh-meta-value">{entity.cr}</span>
                  </div>
                )}
                {entity.creatureType && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.creatureType")}
                    </span>
                    <span className="rvh-meta-value">
                      {entity.creatureType}
                    </span>
                  </div>
                )}
                {entity.system && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.system")}
                    </span>
                    <span className="rvh-meta-value">{entity.system}</span>
                  </div>
                )}
              </>
            )}

            {entity.type === "session" && (
              <>
                {entity.date && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.date")}
                    </span>
                    <span className="rvh-meta-value">
                      {formatDisplayDate(entity.date, lang)}
                    </span>
                  </div>
                )}
                {entity.act && (
                  <div className="rvh-meta-row">
                    <span className="rvh-meta-label">
                      {t("modal.field.act")}
                    </span>
                    <span className="rvh-meta-value">{entity.act}</span>
                  </div>
                )}
              </>
            )}

            {(entity.type === "npc" || entity.type === "pc") &&
              entity.factions.length > 0 && (
                <div className="rvh-meta-stack">
                  <span className="rvh-meta-label">
                    {t("modal.field.factions")}
                  </span>
                  <div className="rvh-pill-wrap">
                    {entity.factions.map((fac) => (
                      <button
                        key={fac}
                        type="button"
                        className="rvh-link-pill"
                        onClick={() => handleLinkBadgeClick(fac)}
                      >
                        {fac}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {entity.tags.length > 0 && (
              <div className="rvh-meta-stack">
                <span className="rvh-meta-label">{t("modal.field.tags")}</span>
                <div className="rvh-pill-wrap">
                  {entity.tags.map((tag) => (
                    <span key={tag} className="rvh-tag-pill">
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {entity.gmOnly && (
              <div className="rvh-gm-secret-badge">
                {t("workspace.gmOnlyBadge")}
              </div>
            )}
          </div>
        </aside>

        {/* Right Column: Editorial Body or Inline Safe YAML Form + Connections */}
        <div className="rvh-studio-content">
          <div className="rvh-detail-heading-block">
            {entity.campaign && (
              <span className="rvh-detail-campaign-kicker">
                {entity.campaign}
              </span>
            )}
            <h1 className="rvh-detail-title">{entity.title}</h1>
          </div>

          {isEditing ? (
            <div className="rvh-edit-form">
              <label className="rvh-field">
                <span>{t("modal.field.title")}</span>
                <input
                  type="text"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                />
              </label>

              {entity.type === "npc" && (
                <div className="rvh-form-grid">
                  <label className="rvh-field">
                    <span>{t("modal.field.status")}</span>
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setDraft({ ...draft, status: e.target.value as NpcStatus })
                      }
                    >
                      <option value="alive">{t("npcStatus.alive")}</option>
                      <option value="dead">{t("npcStatus.dead")}</option>
                      <option value="missing">{t("npcStatus.missing")}</option>
                      <option value="deity">{t("npcStatus.deity")}</option>
                      <option value="unknown">{t("npcStatus.unknown")}</option>
                    </select>
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.role")}</span>
                    <input
                      type="text"
                      value={draft.role}
                      onChange={(e) =>
                        setDraft({ ...draft, role: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.location")}</span>
                    <input
                      type="text"
                      list="rvh-detail-locations"
                      value={draft.location}
                      onChange={(e) =>
                        setDraft({ ...draft, location: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.factions")}</span>
                    <input
                      type="text"
                      list="rvh-detail-factions"
                      value={draft.factions}
                      placeholder={t("modal.field.factionsHint")}
                      onChange={(e) =>
                        setDraft({ ...draft, factions: e.target.value })
                      }
                    />
                  </label>
                </div>
              )}

              {entity.type === "location" && (
                <div className="rvh-form-grid">
                  <label className="rvh-field">
                    <span>{t("modal.field.locationType")}</span>
                    <select
                      value={draft.locationType}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          locationType: e.target.value as LocationType,
                        })
                      }
                    >
                      <option value="region">{t("locationType.region")}</option>
                      <option value="city">{t("locationType.city")}</option>
                      <option value="building">
                        {t("locationType.building")}
                      </option>
                      <option value="dungeon">
                        {t("locationType.dungeon")}
                      </option>
                      <option value="landmark">
                        {t("locationType.landmark")}
                      </option>
                    </select>
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.parent")}</span>
                    <input
                      type="text"
                      list="rvh-detail-locations"
                      value={draft.parent}
                      onChange={(e) =>
                        setDraft({ ...draft, parent: e.target.value })
                      }
                    />
                  </label>
                </div>
              )}

              {entity.type === "item" && (
                <div className="rvh-form-grid">
                  <label className="rvh-field">
                    <span>{t("modal.field.holder")}</span>
                    <input
                      type="text"
                      list="rvh-detail-holders"
                      value={draft.holder}
                      onChange={(e) =>
                        setDraft({ ...draft, holder: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.rarity")}</span>
                    <input
                      type="text"
                      value={draft.rarity}
                      onChange={(e) =>
                        setDraft({ ...draft, rarity: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.category")}</span>
                    <input
                      type="text"
                      value={draft.category}
                      onChange={(e) =>
                        setDraft({ ...draft, category: e.target.value })
                      }
                    />
                  </label>
                </div>
              )}

              {entity.type === "lore" && (
                <label className="rvh-field">
                  <span>{t("modal.field.category")}</span>
                  <input
                    type="text"
                    value={draft.category}
                    onChange={(e) =>
                      setDraft({ ...draft, category: e.target.value })
                    }
                  />
                </label>
              )}

              {entity.type === "pc" && (
                <div className="rvh-form-grid">
                  <label className="rvh-field">
                    <span>{t("modal.field.player")}</span>
                    <input
                      type="text"
                      value={draft.player}
                      onChange={(e) =>
                        setDraft({ ...draft, player: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.class")}</span>
                    <input
                      type="text"
                      value={draft.className}
                      onChange={(e) =>
                        setDraft({ ...draft, className: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.level")}</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={draft.level}
                      onChange={(e) =>
                        setDraft({ ...draft, level: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.factions")}</span>
                    <input
                      type="text"
                      list="rvh-detail-factions"
                      value={draft.factions}
                      onChange={(e) =>
                        setDraft({ ...draft, factions: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-checkbox-field">
                    <input
                      type="checkbox"
                      checked={draft.isMine}
                      onChange={(e) =>
                        setDraft({ ...draft, isMine: e.target.checked })
                      }
                    />
                    <span>{t("modal.field.isMine")}</span>
                  </label>
                </div>
              )}

              {entity.type === "monster" && (
                <div className="rvh-form-grid">
                  <label className="rvh-field">
                    <span>{t("modal.field.system")}</span>
                    <input
                      type="text"
                      value={draft.system}
                      onChange={(e) =>
                        setDraft({ ...draft, system: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.creatureType")}</span>
                    <input
                      type="text"
                      value={draft.creatureType}
                      onChange={(e) =>
                        setDraft({ ...draft, creatureType: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.cr")}</span>
                    <input
                      type="text"
                      value={draft.cr}
                      onChange={(e) =>
                        setDraft({ ...draft, cr: e.target.value })
                      }
                    />
                  </label>
                </div>
              )}

              {entity.type === "session" && (
                <div className="rvh-form-grid">
                  <label className="rvh-field">
                    <span>{t("modal.field.number")}</span>
                    <input
                      type="number"
                      min={1}
                      value={draft.number}
                      onChange={(e) =>
                        setDraft({ ...draft, number: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.date")}</span>
                    <input
                      type="date"
                      value={draft.date}
                      onChange={(e) =>
                        setDraft({ ...draft, date: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.act")}</span>
                    <input
                      type="text"
                      value={draft.act}
                      onChange={(e) =>
                        setDraft({ ...draft, act: e.target.value })
                      }
                    />
                  </label>
                  <label className="rvh-field">
                    <span>{t("modal.field.chapter")}</span>
                    <input
                      type="text"
                      value={draft.chapter}
                      onChange={(e) =>
                        setDraft({ ...draft, chapter: e.target.value })
                      }
                    />
                  </label>
                </div>
              )}

              <div className="rvh-form-grid">
                <label className="rvh-field">
                  <span>{t("modal.field.cover")}</span>
                  <input
                    type="text"
                    value={draft.cover}
                    onChange={(e) =>
                      setDraft({ ...draft, cover: e.target.value })
                    }
                  />
                </label>
                <label className="rvh-field">
                  <span>{t("modal.field.tags")}</span>
                  <input
                    type="text"
                    value={draft.tags}
                    onChange={(e) =>
                      setDraft({ ...draft, tags: e.target.value })
                    }
                  />
                </label>
              </div>

              <label className="rvh-checkbox-field">
                <input
                  type="checkbox"
                  checked={draft.gmOnly}
                  onChange={(e) =>
                    setDraft({ ...draft, gmOnly: e.target.checked })
                  }
                />
                <span>{t("modal.field.gmOnly")}</span>
              </label>

              <datalist id="rvh-detail-locations">
                {campaignLocations.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <datalist id="rvh-detail-factions">
                {campaignFactions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <datalist id="rvh-detail-holders">
                {campaignHolders.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
          ) : (
            <div className="rvh-studio-article rvh-detail-article">
              {entity.rawBody.trim().length > 0 ? (
                <MarkdownBody
                  markdown={entity.rawBody}
                  sourcePath={entity.path}
                  onInternalLinkClick={(target) =>
                    openEntityByName(target, entity.campaignSlug)
                  }
                />
              ) : (
                <p className="rvh-muted-copy">{t("modal.emptyBody")}</p>
              )}
            </div>
          )}

          {/* Automatic Visual Backlinks Section */}
          <section className="rvh-connections-section">
            <div className="rvh-section-heading">
              <IconLink size={15} />
              <h3>{t("modal.connections")}</h3>
            </div>

            {connectionGroups.length === 0 ? (
              <p className="rvh-muted-copy">{t("modal.noConnections")}</p>
            ) : (
              <div className="rvh-connection-groups">
                {connectionGroups.map((group) => (
                  <div key={group.label} className="rvh-connection-group">
                    <span className="rvh-connection-label">{group.label}</span>
                    <div className="rvh-connection-chips">
                      {group.items.map((ref) => (
                        <button
                          key={ref.path}
                          type="button"
                          className="rvh-connection-chip"
                          onClick={() => handleChipClick(ref)}
                        >
                          <EntityTypeIcon type={ref.type} size={13} />
                          <span className="rvh-connection-chip-title">
                            {ref.title}
                          </span>
                          {ref.subtitle && (
                            <span className="rvh-connection-chip-sub">
                              {ref.subtitle}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {lightboxOpen && galleryUrls.length > 0 && (
        <Lightbox
          images={galleryUrls}
          activeIndex={activeImageIdx}
          title={entity.title}
          onChangeIndex={setActiveImageIdx}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
};
