import React, { useMemo, useState } from "react";
import { useHub } from "./HubContext";
import { IconBookOpen, IconSearch, IconShield, IconSparkles } from "./icons";

export const GlobalCharactersView: React.FC = () => {
  const { plugin, index, t, resolveImageSrc, openEntity } = useHub();
  const [search, setSearch] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("all");

  const filteredPcs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return index.pcs.filter((pc) => {
      if (campaignFilter !== "all" && pc.campaignSlug !== campaignFilter) {
        return false;
      }
      if (!query) return true;
      const haystack = [
        pc.title,
        pc.className,
        pc.player,
        pc.campaign,
        ...pc.factions,
        ...pc.tags,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [index.pcs, search, campaignFilter]);

  return (
    <div className="rvh-global-section">
      <div className="rvh-global-header">
        <div>
          <h1>{t("characters.title")}</h1>
          <p className="rvh-muted-copy">{t("characters.subtitle")}</p>
        </div>

        <div className="rvh-toolbar-inline">
          <div className="rvh-search-box">
            <IconSearch size={14} />
            <input
              type="text"
              value={search}
              placeholder={t("workspace.searchPlaceholder")}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {index.campaigns.length > 0 && (
            <select
              className="rvh-select"
              value={campaignFilter}
              aria-label={t("characters.filterCampaign")}
              onChange={(e) => setCampaignFilter(e.target.value)}
            >
              <option value="all">{t("characters.allCampaigns")}</option>
              {index.campaigns.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {filteredPcs.length === 0 ? (
        <div className="rvh-empty-state-box">{t("characters.empty")}</div>
      ) : (
        <div className="rvh-pc-gallery">
          {filteredPcs.map((pc) => {
            const coverSrc = resolveImageSrc(pc.cover, pc.path);
            return (
              <article
                key={pc.path}
                role="button"
                tabIndex={0}
                className={
                  pc.isMine
                    ? "rvh-pc-card rvh-pc-card--mine"
                    : "rvh-pc-card"
                }
                onClick={() => openEntity(pc)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openEntity(pc);
                  }
                }}
              >
                <div className="rvh-pc-card-portrait">
                  {coverSrc ? (
                    <img src={coverSrc} alt={pc.title} loading="lazy" />
                  ) : (
                    <div className="rvh-entity-fallback-art rvh-entity-fallback-art--poster">
                      <IconShield size={32} />
                    </div>
                  )}
                  <div className="rvh-poster-top-badges">
                    {pc.isMine && (
                      <span className="rvh-mine-pill">
                        <IconSparkles size={11} />
                        <span>{t("characters.mineBadge")}</span>
                      </span>
                    )}
                    {pc.characterSheet && (
                      <span className="rvh-subtle-pill rvh-subtle-pill--solid">
                        {t("characters.sheet5eBadge")}
                      </span>
                    )}
                  </div>
                </div>

                <div className="rvh-pc-card-body">
                  <h3>{pc.title}</h3>
                  <p className="rvh-entity-card-sub">
                    {[
                      pc.className,
                      pc.level !== undefined
                        ? t("party.levelShort", { level: pc.level })
                        : undefined,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="rvh-pc-campaign-label">
                    {pc.campaign}
                    {pc.player ? ` · ${pc.player}` : ""}
                  </p>

                  <div className="rvh-pc-pills">
                    {pc.sheetSummary?.hpMax !== undefined && (
                      <span className="rvh-mini-chip">
                        {t("party.hp")} {pc.sheetSummary.hpCurrent ?? pc.sheetSummary.hpMax}/{pc.sheetSummary.hpMax}
                      </span>
                    )}
                    {pc.sheetSummary?.ac !== undefined && (
                      <span className="rvh-mini-chip">
                        {t("party.ac")} {pc.sheetSummary.ac}
                      </span>
                    )}
                    {pc.satelliteNotes.length > 0 && (
                      <span className="rvh-mini-chip">
                        {t("characters.satelliteCount", {
                          count: pc.satelliteNotes.length,
                        })}
                      </span>
                    )}
                  </div>

                  {pc.isMine && (
                    <div className="rvh-pc-card-actions">
                      <button
                        type="button"
                        className="rvh-btn rvh-btn--secondary rvh-btn--sm rvh-pc-journal-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          void plugin.activateNotebooksView({ pcPath: pc.path });
                        }}
                      >
                        <IconBookOpen size={13} />
                        <span>{t("characters.openJournal3d")}</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
