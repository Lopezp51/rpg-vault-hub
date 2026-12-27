import React, { useMemo, useState } from "react";
import { Notice } from "obsidian";
import { buildCampaignThemeVars } from "../data/themes";
import type { AnyEntityRecord, CampaignRecord, CampaignRole } from "../data/types";
import { useHub } from "./HubContext";
import {
  EntityTypeIcon,
  IconBookOpen,
  IconCompass,
  IconCrown,
  IconPlus,
  IconShield,
  IconSparkles,
} from "./icons";

interface StorefrontViewProps {
  onOpenCampaign: (campaign: CampaignRecord, initialTab?: "book" | "npcs") => void;
  onContinueCampaign: (campaign: CampaignRecord, sessionPath?: string) => void;
  onCreateCampaign: () => void;
}

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  onOpenCampaign,
  onContinueCampaign,
  onCreateCampaign,
}) => {
  const {
    plugin,
    index,
    settings,
    isDark,
    t,
    refresh,
    resolveImageSrc,
    openEntity,
  } = useHub();

  const [roleFilter, setRoleFilter] = useState<"all" | CampaignRole>("all");
  const [spotlightSlug, setSpotlightSlug] = useState<string | undefined>(
    settings.lastActiveCampaignSlug
  );
  const [generatingDemo, setGeneratingDemo] = useState(false);

  const spotlightCampaign = useMemo(() => {
    if (index.campaigns.length === 0) return undefined;
    if (spotlightSlug) {
      const found = index.campaigns.find((c) => c.slug === spotlightSlug);
      if (found) return found;
    }
    return index.campaigns.find((c) => c.status === "active") ?? index.campaigns[0];
  }, [index.campaigns, spotlightSlug]);

  const campaignStatsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        sessions: number;
        npcs: number;
        locations: number;
        pcs: number;
        lore: number;
        items: number;
        latestSessionTitle?: string;
        latestSessionPath?: string;
      }
    >();

    for (const c of index.campaigns) {
      const cSessions = index.sessions.filter((s) => s.campaignSlug === c.slug);
      const latest = cSessions.length > 0 ? cSessions[cSessions.length - 1] : undefined;
      map.set(c.slug, {
        sessions: cSessions.length,
        npcs: index.npcs.filter((n) => n.campaignSlug === c.slug).length,
        locations: index.locations.filter((l) => l.campaignSlug === c.slug).length,
        pcs: index.pcs.filter((p) => p.campaignSlug === c.slug).length,
        lore: index.lore.filter((l) => l.campaignSlug === c.slug).length,
        items: index.items.filter((i) => i.campaignSlug === c.slug).length,
        latestSessionTitle: latest?.title,
        latestSessionPath: latest?.path,
      });
    }
    return map;
  }, [index]);

  const filteredCampaigns = useMemo(() => {
    if (roleFilter === "all") return index.campaigns;
    return index.campaigns.filter((c) => c.role === roleFilter);
  }, [index.campaigns, roleFilter]);

  const recentActivity = useMemo(() => {
    const all: AnyEntityRecord[] = [
      ...index.sessions,
      ...index.npcs,
      ...index.locations,
      ...index.lore,
      ...index.items,
      ...index.pcs,
    ];
    return all.sort((a, b) => b.mtime - a.mtime).slice(0, 8);
  }, [index]);

  const spotlightThemeStyle = useMemo(
    () =>
      buildCampaignThemeVars(
        spotlightCampaign?.accent,
        settings.dynamicCampaignTheme,
        isDark
      ) as React.CSSProperties,
    [spotlightCampaign?.accent, settings.dynamicCampaignTheme, isDark]
  );

  const handleGenerateDemoQuick = async () => {
    setGeneratingDemo(true);
    try {
      const count = await plugin.generateDemo();
      await refresh();
      new Notice(t("settings.demoGeneratedNotice", { count }));
    } finally {
      setGeneratingDemo(false);
    }
  };

  if (index.campaigns.length === 0) {
    return (
      <div className="rvh-storefront-empty">
        <div className="rvh-empty-hero-card">
          <div className="rvh-empty-emblem">
            <IconCompass size={38} />
          </div>
          <h2>{t("storefront.emptyTitle")}</h2>
          <p>{t("storefront.emptyBody")}</p>
          <div className="rvh-empty-actions">
            <button
              type="button"
              className="rvh-btn rvh-btn--primary"
              onClick={onCreateCampaign}
            >
              <IconPlus size={15} />
              <span>{t("action.createCampaign")}</span>
            </button>
            <button
              type="button"
              className="rvh-btn rvh-btn--secondary"
              disabled={generatingDemo}
              onClick={() => void handleGenerateDemoQuick()}
            >
              <IconSparkles size={15} />
              <span>{t("action.generateDemo")}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const spotlightStats = spotlightCampaign
    ? campaignStatsMap.get(spotlightCampaign.slug)
    : undefined;
  const spotlightCoverSrc = spotlightCampaign
    ? resolveImageSrc(spotlightCampaign.cover, spotlightCampaign.path)
    : undefined;

  return (
    <div className="rvh-storefront">
      {/* Hero Spotlight */}
      {spotlightCampaign && (
        <section
          className="rvh-hero"
          style={spotlightThemeStyle}
        >
          <div className="rvh-hero-accent-line" />
          <div className="rvh-hero-grid">
            <div className="rvh-hero-cover-col">
              {spotlightCoverSrc ? (
                <img
                  src={spotlightCoverSrc}
                  alt={spotlightCampaign.title}
                  className="rvh-hero-cover"
                />
              ) : (
                <div className="rvh-hero-cover-fallback">
                  <IconCompass size={42} />
                </div>
              )}
            </div>

            <div className="rvh-hero-main">
              <div className="rvh-hero-eyebrow-row">
                <span className="rvh-hero-kicker">{t("storefront.spotlight")}</span>
                <span className={`rvh-role-badge rvh-role-badge--${spotlightCampaign.role}`}>
                  {spotlightCampaign.role === "gm" ? (
                    <IconCrown size={12} />
                  ) : (
                    <IconShield size={12} />
                  )}
                  <span>{t(`role.${spotlightCampaign.role}`)}</span>
                </span>
                <span className="rvh-subtle-pill">{spotlightCampaign.system}</span>
                <span className={`rvh-campaign-status rvh-campaign-status--${spotlightCampaign.status}`}>
                  {t(`campaignStatus.${spotlightCampaign.status}`)}
                </span>
              </div>

              <h1 className="rvh-hero-title">{spotlightCampaign.title}</h1>
              {spotlightCampaign.bodyExcerpt && (
                <p className="rvh-hero-excerpt">{spotlightCampaign.bodyExcerpt}</p>
              )}

              <div className="rvh-hero-last-session">
                <IconBookOpen size={14} />
                <span>
                  {spotlightStats?.latestSessionTitle
                    ? t("storefront.lastSession", {
                        title: spotlightStats.latestSessionTitle,
                      })
                    : t("storefront.noSessionsYet")}
                </span>
              </div>

              <div className="rvh-hero-actions">
                <button
                  type="button"
                  className="rvh-btn rvh-btn--primary"
                  onClick={() =>
                    onContinueCampaign(
                      spotlightCampaign,
                      spotlightStats?.latestSessionPath
                    )
                  }
                >
                  <IconBookOpen size={15} />
                  <span>{t("action.continue")}</span>
                </button>
                <button
                  type="button"
                  className="rvh-btn rvh-btn--secondary"
                  onClick={() => onOpenCampaign(spotlightCampaign, "npcs")}
                >
                  <span>{t("action.openCampaign")}</span>
                </button>

                {index.campaigns.length > 1 && (
                  <div className="rvh-hero-switcher" aria-label={t("storefront.switchSpotlight")}>
                    {index.campaigns.slice(0, 5).map((c) => (
                      <button
                        key={c.slug}
                        type="button"
                        className={
                          c.slug === spotlightCampaign.slug
                            ? "rvh-switcher-pill rvh-switcher-pill--active"
                            : "rvh-switcher-pill"
                        }
                        onClick={() => setSpotlightSlug(c.slug)}
                      >
                        {c.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* KPI Column */}
            <div className="rvh-hero-kpis">
              <div className="rvh-kpi-card">
                <span className="rvh-kpi-value">{spotlightStats?.sessions ?? 0}</span>
                <span className="rvh-kpi-label">{t("storefront.kpi.sessions")}</span>
              </div>
              <div className="rvh-kpi-card">
                <span className="rvh-kpi-value">{spotlightStats?.npcs ?? 0}</span>
                <span className="rvh-kpi-label">{t("storefront.kpi.npcs")}</span>
              </div>
              <div className="rvh-kpi-card">
                <span className="rvh-kpi-value">{spotlightStats?.locations ?? 0}</span>
                <span className="rvh-kpi-label">{t("storefront.kpi.locations")}</span>
              </div>
              <div className="rvh-kpi-card">
                <span className="rvh-kpi-value">{spotlightStats?.pcs ?? 0}</span>
                <span className="rvh-kpi-label">{t("storefront.kpi.party")}</span>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Lower Dual Layout: Shelf + Recent Activity */}
      <div className="rvh-storefront-columns">
        <section className="rvh-shelf-section">
          <div className="rvh-section-header">
            <h2>{t("storefront.shelfTitle")}</h2>
            <div className="rvh-section-controls">
              <div className="rvh-segmented">
                {(["all", "player", "gm"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={
                      roleFilter === r
                        ? "rvh-seg-btn rvh-seg-btn--active"
                        : "rvh-seg-btn"
                    }
                    onClick={() => setRoleFilter(r)}
                  >
                    {r === "all" ? t("storefront.filterAll") : t(`role.${r}`)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="rvh-btn rvh-btn--ghost"
                onClick={onCreateCampaign}
              >
                <IconPlus size={14} />
                <span>{t("action.new")}</span>
              </button>
            </div>
          </div>

          <div className="rvh-campaign-shelf">
            {filteredCampaigns.map((campaign) => {
              const stats = campaignStatsMap.get(campaign.slug);
              const coverSrc = resolveImageSrc(campaign.cover, campaign.path);
              const cardTheme = buildCampaignThemeVars(
                campaign.accent,
                settings.dynamicCampaignTheme,
                isDark
              ) as React.CSSProperties;

              return (
                <article
                  key={campaign.path}
                  className="rvh-campaign-card"
                  style={cardTheme}
                  onClick={() => onOpenCampaign(campaign, "book")}
                >
                  <div className="rvh-campaign-card-cover">
                    {coverSrc ? (
                      <img src={coverSrc} alt={campaign.title} loading="lazy" />
                    ) : (
                      <div className="rvh-entity-fallback-art rvh-entity-fallback-art--poster">
                        <IconCompass size={32} />
                      </div>
                    )}
                    <div className="rvh-campaign-card-badges">
                      <span className={`rvh-role-badge rvh-role-badge--${campaign.role}`}>
                        {campaign.role === "gm" ? (
                          <IconCrown size={11} />
                        ) : (
                          <IconShield size={11} />
                        )}
                        <span>{t(`role.${campaign.role}`)}</span>
                      </span>
                    </div>
                  </div>
                  <div className="rvh-campaign-card-body">
                    <div className="rvh-campaign-card-top">
                      <h3>{campaign.title}</h3>
                      <span className={`rvh-campaign-status rvh-campaign-status--${campaign.status}`}>
                        {t(`campaignStatus.${campaign.status}`)}
                      </span>
                    </div>
                    <p className="rvh-campaign-card-meta">
                      {campaign.system}
                      {campaign.setting ? ` · ${campaign.setting}` : ""}
                    </p>
                    {campaign.bodyExcerpt && (
                      <p className="rvh-campaign-card-excerpt">
                        {campaign.bodyExcerpt}
                      </p>
                    )}
                    <div className="rvh-campaign-card-stats">
                      <span>
                        {stats?.sessions ?? 0} {t("storefront.kpi.sessions").toLowerCase()}
                      </span>
                      <span>·</span>
                      <span>
                        {stats?.npcs ?? 0} {t("storefront.kpi.npcs")}
                      </span>
                      <span>·</span>
                      <span>
                        {stats?.locations ?? 0} {t("storefront.kpi.locations").toLowerCase()}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <aside className="rvh-recent-panel">
          <div className="rvh-section-header">
            <h2>{t("storefront.recentActivity")}</h2>
          </div>

          {recentActivity.length === 0 ? (
            <p className="rvh-muted-copy">{t("storefront.recentEmpty")}</p>
          ) : (
            <div className="rvh-recent-list">
              {recentActivity.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  className="rvh-recent-item"
                  onClick={() => openEntity(item)}
                >
                  <div className="rvh-recent-icon">
                    <EntityTypeIcon type={item.type} size={14} />
                  </div>
                  <div className="rvh-recent-info">
                    <span className="rvh-recent-title">{item.title}</span>
                    <span className="rvh-recent-sub">
                      {t(`entityType.${item.type}`)}
                      {item.campaign ? ` · ${item.campaign}` : ""}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
