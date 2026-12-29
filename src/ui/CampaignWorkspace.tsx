import React, { useEffect, useMemo, useState } from "react";
import { normalizeEntityName } from "../data/schema";
import { hasGmSecrets } from "../data/sessionLayers";
import { buildCampaignThemeVars } from "../data/themes";
import type {
  AnyEntityRecord,
  CampaignRecord,
  EntityType,
  SessionRecord,
  ViewMode,
} from "../data/types";
import { EntityGrid, type NpcGroupMode } from "./EntityGrid";
import { useHub } from "./HubContext";
import {
  IconArrowLeft,
  IconBookOpen,
  IconCards,
  IconCrown,
  IconDownload,
  IconEye,
  IconEyeOff,
  IconFeather,
  IconGem,
  IconGrid,
  IconList,
  IconMapPin,
  IconPlus,
  IconScroll,
  IconSearch,
  IconShield,
  IconSkull,
  IconUsers,
} from "./icons";

export type CampaignTab =
  | "book"
  | "npcs"
  | "locations"
  | "lore"
  | "items"
  | "party"
  | "bestiary";

interface CampaignWorkspaceProps {
  campaign: CampaignRecord;
  activeTab: CampaignTab;
  initialSessionPath?: string;
  onChangeTab: (tab: CampaignTab) => void;
  onBackToStorefront: () => void;
  onOpenCreate: (defaultType?: EntityType) => void;
  onOpenNotebookLm: () => void;
  onOpenInNotebook?: (sessionPath?: string) => void;
  onOpenInChronicle?: (sessionPath?: string) => void;
  renderBookReader?: (args: {
    campaign: CampaignRecord;
    sessions: SessionRecord[];
    initialSessionPath?: string;
    gmViewEnabled: boolean;
  }) => React.ReactNode;
  renderPartyView?: (args: { campaign: CampaignRecord }) => React.ReactNode;
}

const TAB_DEFAULT_CREATE_TYPE: Record<CampaignTab, EntityType> = {
  book: "session",
  npcs: "npc",
  locations: "location",
  lore: "lore",
  items: "item",
  party: "pc",
  bestiary: "monster",
};

export const CampaignWorkspace: React.FC<CampaignWorkspaceProps> = ({
  campaign,
  activeTab,
  initialSessionPath,
  onChangeTab,
  onBackToStorefront,
  onOpenCreate,
  onOpenNotebookLm,
  onOpenInNotebook,
  onOpenInChronicle,
  renderBookReader,
  renderPartyView,
}) => {
  const { index, settings, isDark, t, updateSettings, openEntity } = useHub();

  const [search, setSearch] = useState("");
  const [npcGroupMode, setNpcGroupMode] = useState<NpcGroupMode>("city");
  const [locationTreeMode, setLocationTreeMode] = useState(true);
  const [showGmOnly, setShowGmOnly] = useState(campaign.role === "gm");

  useEffect(() => {
    setShowGmOnly(campaign.role === "gm");
  }, [campaign.slug, campaign.role]);

  const campaignSessions = useMemo(
    () =>
      index.sessions
        .filter((s) => s.campaignSlug === campaign.slug)
        .filter((s) => showGmOnly || !s.gmOnly),
    [index.sessions, campaign.slug, showGmOnly]
  );

  const campaignNpcs = useMemo(
    () =>
      index.npcs
        .filter((n) => n.campaignSlug === campaign.slug)
        .filter((n) => showGmOnly || !n.gmOnly),
    [index.npcs, campaign.slug, showGmOnly]
  );

  const campaignLocations = useMemo(
    () =>
      index.locations
        .filter((l) => l.campaignSlug === campaign.slug)
        .filter((l) => showGmOnly || !l.gmOnly),
    [index.locations, campaign.slug, showGmOnly]
  );

  const campaignLore = useMemo(
    () =>
      index.lore
        .filter((l) => l.campaignSlug === campaign.slug)
        .filter((l) => showGmOnly || !l.gmOnly),
    [index.lore, campaign.slug, showGmOnly]
  );

  const campaignItems = useMemo(
    () =>
      index.items
        .filter((i) => i.campaignSlug === campaign.slug)
        .filter((i) => showGmOnly || !i.gmOnly),
    [index.items, campaign.slug, showGmOnly]
  );

  const campaignParty = useMemo(
    () => index.pcs.filter((p) => p.campaignSlug === campaign.slug),
    [index.pcs, campaign.slug]
  );

  const campaignMonsters = useMemo(
    () =>
      index.monsters.filter(
        (m) =>
          m.campaignSlug === campaign.slug ||
          m.campaigns.some(
            (c) => normalizeEntityName(c) === normalizeEntityName(campaign.title)
          )
      ),
    [index.monsters, campaign.slug, campaign.title]
  );

  const currentTabRawEntities: AnyEntityRecord[] = useMemo(() => {
    switch (activeTab) {
      case "npcs":
        return campaignNpcs;
      case "locations":
        return campaignLocations;
      case "lore":
        return campaignLore;
      case "items":
        return campaignItems;
      case "party":
        return campaignParty;
      case "bestiary":
        return campaignMonsters;
      case "book":
        return campaignSessions;
    }
  }, [
    activeTab,
    campaignNpcs,
    campaignLocations,
    campaignLore,
    campaignItems,
    campaignParty,
    campaignMonsters,
    campaignSessions,
  ]);

  const filteredEntities = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return currentTabRawEntities;
    return currentTabRawEntities.filter((entity) => {
      const tokens: (string | undefined)[] = [
        entity.title,
        entity.bodyExcerpt,
        ...entity.tags,
      ];
      if (entity.type === "npc") {
        tokens.push(entity.location, entity.role, ...entity.factions);
      } else if (entity.type === "location") {
        tokens.push(entity.parent, entity.locationType);
      } else if (entity.type === "item") {
        tokens.push(entity.holder, entity.rarity, entity.category);
      } else if (entity.type === "lore") {
        tokens.push(entity.category, ...entity.related);
      } else if (entity.type === "pc") {
        tokens.push(entity.player, entity.className, ...entity.factions);
      } else if (entity.type === "monster") {
        tokens.push(entity.creatureType, entity.cr, entity.system);
      } else if (entity.type === "session") {
        tokens.push(entity.act, entity.chapter, entity.date, ...entity.locations);
      }
      return tokens
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [currentTabRawEntities, search]);

  const themeStyle = useMemo(
    () =>
      buildCampaignThemeVars(
        campaign.accent,
        settings.dynamicCampaignTheme,
        isDark
      ) as React.CSSProperties,
    [campaign.accent, settings.dynamicCampaignTheme, isDark]
  );

  const handleSetViewMode = (mode: ViewMode) => {
    void updateSettings({ viewMode: mode });
  };

  const tabs: {
    id: CampaignTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }[] = [
    {
      id: "book",
      label: t("tab.book"),
      count: campaignSessions.length,
      icon: <IconBookOpen size={14} />,
    },
    {
      id: "npcs",
      label: t("tab.npcs"),
      count: campaignNpcs.length,
      icon: <IconUsers size={14} />,
    },
    {
      id: "locations",
      label: t("tab.locations"),
      count: campaignLocations.length,
      icon: <IconMapPin size={14} />,
    },
    {
      id: "lore",
      label: t("tab.lore"),
      count: campaignLore.length,
      icon: <IconScroll size={14} />,
    },
    {
      id: "items",
      label: t("tab.items"),
      count: campaignItems.length,
      icon: <IconGem size={14} />,
    },
    {
      id: "party",
      label: t("tab.party"),
      count: campaignParty.length,
      icon: <IconShield size={14} />,
    },
    {
      id: "bestiary",
      label: t("tab.bestiary"),
      count: campaignMonsters.length,
      icon: <IconSkull size={14} />,
    },
  ];

  const hasAnyGmSecrets = useMemo(
    () =>
      campaign.role === "gm" ||
      index.npcs.some(
        (n) => n.campaignSlug === campaign.slug && (n.gmOnly || n.spoiler)
      ) ||
      index.locations.some(
        (l) => l.campaignSlug === campaign.slug && (l.gmOnly || l.spoiler)
      ) ||
      index.lore.some(
        (l) => l.campaignSlug === campaign.slug && (l.gmOnly || l.spoiler)
      ) ||
      index.items.some(
        (i) => i.campaignSlug === campaign.slug && (i.gmOnly || i.spoiler)
      ) ||
      index.sessions.some(
        (s) =>
          s.campaignSlug === campaign.slug &&
          (s.gmOnly || s.spoiler || hasGmSecrets(s.rawBody))
      ),
    [index, campaign.slug, campaign.role]
  );

  const showEncyclopediaControls =
    activeTab !== "book" && !(activeTab === "party" && Boolean(renderPartyView));

  return (
    <div className="rvh-campaign-workspace" style={themeStyle}>
      {/* Campaign Editorial Header */}
      <header className="rvh-campaign-header">
        <div className="rvh-campaign-accent-line" />
        <div className="rvh-campaign-header-top">
          <div className="rvh-breadcrumb-group">
            <button
              type="button"
              className="rvh-back-link"
              onClick={onBackToStorefront}
            >
              <IconArrowLeft size={14} />
              <span>{t("nav.storefront")}</span>
            </button>
            <span className="rvh-breadcrumb-sep">›</span>
            <h1 className="rvh-campaign-title">{campaign.title}</h1>
            <span className={`rvh-role-badge rvh-role-badge--${campaign.role}`}>
              {campaign.role === "gm" ? (
                <IconCrown size={11} />
              ) : (
                <IconShield size={11} />
              )}
              <span>{t(`role.${campaign.role}`)}</span>
            </span>
            <span className="rvh-subtle-pill">{campaign.system}</span>
          </div>

          <div className="rvh-campaign-actions">
            {hasAnyGmSecrets && (
              <button
                type="button"
                className={
                  showGmOnly
                    ? "rvh-btn rvh-btn--ghost rvh-btn--gm-active"
                    : "rvh-btn rvh-btn--ghost"
                }
                onClick={() => setShowGmOnly((prev) => !prev)}
                title={
                  showGmOnly
                    ? t("workspace.hideGmOnly")
                    : t("workspace.showGmOnly")
                }
              >
                {showGmOnly ? <IconEye size={14} /> : <IconEyeOff size={14} />}
                <span>
                  {showGmOnly ? t("book.gmMode") : t("book.tableMode")}
                </span>
              </button>
            )}
            {onOpenInNotebook && (
              <button
                type="button"
                className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                onClick={() => onOpenInNotebook(initialSessionPath)}
                title={t("book.openInNotebook")}
              >
                <IconBookOpen size={14} />
                <span>{t("nav.modeNotebooks")}</span>
              </button>
            )}
            {onOpenInChronicle && (
              <button
                type="button"
                className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                onClick={() => onOpenInChronicle(initialSessionPath)}
                title={t("nav.modeChronicle")}
              >
                <IconFeather size={14} />
                <span>{t("nav.modeChronicle")}</span>
              </button>
            )}
            <button
              type="button"
              className="rvh-btn rvh-btn--secondary"
              onClick={onOpenNotebookLm}
            >
              <IconDownload size={14} />
              <span>{t("action.notebookLm")}</span>
            </button>
            <button
              type="button"
              className="rvh-btn rvh-btn--primary"
              onClick={() => onOpenCreate(TAB_DEFAULT_CREATE_TYPE[activeTab])}
            >
              <IconPlus size={14} />
              <span>{t("action.new")}</span>
            </button>
          </div>
        </div>

        {/* Campaign Tabs */}
        <nav className="rvh-campaign-tabs" aria-label={campaign.title}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={
                activeTab === tab.id
                  ? "rvh-tab-btn rvh-tab-btn--active"
                  : "rvh-tab-btn"
              }
              onClick={() => onChangeTab(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
              <span className="rvh-tab-count">{tab.count}</span>
            </button>
          ))}
        </nav>
      </header>

      {/* Encyclopedia Filter Toolbar */}
      {showEncyclopediaControls && (
        <div className="rvh-workspace-toolbar">
          <div className="rvh-search-box rvh-search-box--wide">
            <IconSearch size={14} />
            <input
              type="text"
              value={search}
              placeholder={t("workspace.searchPlaceholder")}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="rvh-toolbar-right">
            {activeTab === "npcs" && (
              <div className="rvh-segmented">
                {(["city", "status", "none"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={
                      npcGroupMode === mode
                        ? "rvh-seg-btn rvh-seg-btn--active"
                        : "rvh-seg-btn"
                    }
                    onClick={() => setNpcGroupMode(mode)}
                  >
                    {mode === "city"
                      ? t("workspace.groupCity")
                      : mode === "status"
                      ? t("workspace.groupStatus")
                      : t("workspace.groupNone")}
                  </button>
                ))}
              </div>
            )}

            {activeTab === "locations" && (
              <div className="rvh-segmented">
                <button
                  type="button"
                  className={
                    locationTreeMode
                      ? "rvh-seg-btn rvh-seg-btn--active"
                      : "rvh-seg-btn"
                  }
                  onClick={() => setLocationTreeMode(true)}
                >
                  {t("workspace.groupHierarchy")}
                </button>
                <button
                  type="button"
                  className={
                    !locationTreeMode
                      ? "rvh-seg-btn rvh-seg-btn--active"
                      : "rvh-seg-btn"
                  }
                  onClick={() => setLocationTreeMode(false)}
                >
                  {t("workspace.viewPoster")}
                </button>
              </div>
            )}

            {!(activeTab === "locations" && locationTreeMode) && (
              <div className="rvh-segmented">
                <button
                  type="button"
                  className={
                    settings.viewMode === "poster"
                      ? "rvh-seg-btn rvh-seg-btn--active"
                      : "rvh-seg-btn"
                  }
                  onClick={() => handleSetViewMode("poster")}
                  title={t("workspace.viewPoster")}
                >
                  <IconGrid size={13} />
                  <span>{t("workspace.viewPoster")}</span>
                </button>
                <button
                  type="button"
                  className={
                    settings.viewMode === "cards"
                      ? "rvh-seg-btn rvh-seg-btn--active"
                      : "rvh-seg-btn"
                  }
                  onClick={() => handleSetViewMode("cards")}
                  title={t("workspace.viewCards")}
                >
                  <IconCards size={13} />
                  <span>{t("workspace.viewCards")}</span>
                </button>
                <button
                  type="button"
                  className={
                    settings.viewMode === "list"
                      ? "rvh-seg-btn rvh-seg-btn--active"
                      : "rvh-seg-btn"
                  }
                  onClick={() => handleSetViewMode("list")}
                  title={t("workspace.viewList")}
                >
                  <IconList size={13} />
                  <span>{t("workspace.viewList")}</span>
                </button>
              </div>
            )}

            <span className="rvh-results-count">
              {t("workspace.resultsCount", { count: filteredEntities.length })}
            </span>
          </div>
        </div>
      )}

      {/* Active Tab Content */}
      <div className="rvh-workspace-content">
        {activeTab === "book" ? (
          renderBookReader ? (
            renderBookReader({
              campaign,
              sessions: campaignSessions,
              initialSessionPath,
              gmViewEnabled: showGmOnly,
            })
          ) : (
            <div className="rvh-book-preview">
              <div className="rvh-book-preview-header">
                <div>
                  <h2>{t("workspace.bookPreviewTitle")}</h2>
                  <p className="rvh-muted-copy">
                    {t("workspace.bookPreviewSubtitle")}
                  </p>
                </div>
                <button
                  type="button"
                  className="rvh-btn rvh-btn--primary"
                  onClick={() => onOpenCreate("session")}
                >
                  <IconPlus size={14} />
                  <span>{t("entityType.session")}</span>
                </button>
              </div>

              {campaignSessions.length === 0 ? (
                <div className="rvh-empty-state-box">
                  {t("workspace.noSessions")}
                </div>
              ) : (
                <div className="rvh-session-index-list">
                  {campaignSessions.map((session) => (
                    <button
                      key={session.path}
                      type="button"
                      className={
                        session.path === initialSessionPath
                          ? "rvh-session-chapter-card rvh-session-chapter-card--highlight"
                          : "rvh-session-chapter-card"
                      }
                      onClick={() => openEntity(session)}
                    >
                      <div className="rvh-session-chapter-num">
                        {String(session.number || 0).padStart(2, "0")}
                      </div>
                      <div className="rvh-session-chapter-body">
                        <div className="rvh-session-chapter-meta">
                          {session.act && <span>{session.act}</span>}
                          {session.chapter && <span>{session.chapter}</span>}
                          {session.date && <span>{session.date}</span>}
                        </div>
                        <h3>{session.title}</h3>
                        {session.bodyExcerpt && (
                          <p className="rvh-session-chapter-excerpt">
                            {session.bodyExcerpt}
                          </p>
                        )}
                        {session.locations.length > 0 && (
                          <div className="rvh-pill-wrap">
                            {session.locations.map((loc) => (
                              <span key={loc} className="rvh-mini-chip">
                                <IconMapPin size={11} />
                                <span>{loc}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        ) : activeTab === "party" && renderPartyView ? (
          renderPartyView({ campaign })
        ) : (
          <EntityGrid
            entities={filteredEntities}
            viewMode={settings.viewMode}
            cardWidth={settings.cardWidth}
            npcGroupMode={activeTab === "npcs" ? npcGroupMode : "none"}
            locationTreeMode={activeTab === "locations" && locationTreeMode}
            onSelect={openEntity}
            emptyMessage={t("workspace.emptyTab", {
              tab: t(`tab.${activeTab}`),
            })}
          />
        )}
      </div>
    </div>
  );
};
