import React, { useMemo } from "react";
import {
  computeChronicleStats,
  resolveCampaignGrimoireConfig,
  resolveCharacterGrimoireConfig,
} from "../data/grimoire";
import { slugify } from "../data/schema";
import type { CampaignRecord, GrimoireBookMode, PcRecord } from "../data/types";
import { GrimoireCoverArt } from "./GrimoireCoverArt";
import { useHub } from "./HubContext";
import {
  IconBookMarked,
  IconBookOpen,
  IconFeather,
  IconPalette,
  IconPin,
  IconPlus,
  IconShield,
} from "./icons";

export type NotebookShelfTab = "characters" | "campaigns";

interface BookShelfViewProps {
  mode: GrimoireBookMode;
  initialShelfTab?: NotebookShelfTab;
  defaultTarget?: { readonly pcPath?: string; readonly campaignSlug?: string };
  onShelfTabChange?: (tab: NotebookShelfTab) => void;
  onSelectCampaign: (campaign: CampaignRecord) => void;
  onSelectCharacter?: (pc: PcRecord) => void;
  onCustomizeCampaign?: (campaign: CampaignRecord) => void;
  onCustomizeCharacter?: (pc: PcRecord) => void;
  onTogglePinCharacter?: (pc: PcRecord) => void;
  onTogglePinCampaign?: (campaign: CampaignRecord) => void;
  onCreateCampaign: () => void;
  onCreateCharacter?: () => void;
  utilityActions?: React.ReactNode;
}

export const BookShelfView: React.FC<BookShelfViewProps> = ({
  mode,
  defaultTarget,
  onSelectCampaign,
  onSelectCharacter,
  onCustomizeCampaign,
  onCustomizeCharacter,
  onTogglePinCharacter,
  onTogglePinCampaign,
  onCreateCampaign,
  onCreateCharacter,
  utilityActions,
}) => {
  const { index, t, resolveImageSrc } = useHub();

  const isChronicle = mode === "chronicle";
  const activeTab: NotebookShelfTab = isChronicle ? "campaigns" : "characters";

  const characterItems = useMemo(() => {
    const myPcs = index.pcs
      .filter((pc) => pc.isMine)
      .sort((a, b) => a.title.localeCompare(b.title));

    return myPcs.map((pc) => {
      const config = resolveCharacterGrimoireConfig(pc);
      const coverImageUrl = resolveImageSrc(config.coverImage, pc.path);
      const linkedCampaign = index.campaigns.find(
        (c) => c.slug === pc.campaignSlug
      );
      const gmEnabled = linkedCampaign?.role === "gm";
      const sessionsCount = linkedCampaign
        ? index.sessions.filter(
            (s) =>
              s.campaignSlug === linkedCampaign.slug &&
              (gmEnabled || !s.gmOnly)
          ).length
        : 0;
      const satelliteCount = pc.satelliteNotes.filter(
        (n) => n.kind !== "excalidraw"
      ).length;

      return {
        pc,
        config,
        coverImageUrl,
        linkedCampaign,
        sessionsCount,
        satelliteCount,
      };
    });
  }, [index, resolveImageSrc]);

  const campaignItems = useMemo(() => {
    return index.campaigns.map((campaign) => {
      const config = resolveCampaignGrimoireConfig(campaign);
      const coverImageUrl = resolveImageSrc(config.coverImage, campaign.path);
      const gmEnabled = campaign.role === "gm";
      const sessions = index.sessions.filter(
        (s) => s.campaignSlug === campaign.slug && (gmEnabled || !s.gmOnly)
      );
      const npcsCount = index.npcs.filter(
        (n) => n.campaignSlug === campaign.slug && (gmEnabled || !n.gmOnly)
      ).length;
      const locationsCount = index.locations.filter(
        (l) => l.campaignSlug === campaign.slug && (gmEnabled || !l.gmOnly)
      ).length;
      const chronicleStats = computeChronicleStats(sessions, gmEnabled);

      return {
        campaign,
        config,
        coverImageUrl,
        sessionsCount: sessions.length,
        npcsCount,
        locationsCount,
        chronicleStats,
      };
    });
  }, [index, resolveImageSrc]);

  const handleCampaignKeyDown = (
    evt: React.KeyboardEvent<HTMLElement>,
    campaign: CampaignRecord
  ): void => {
    if (evt.key === "Enter" || evt.key === " ") {
      evt.preventDefault();
      onSelectCampaign(campaign);
    }
  };

  const handleCharacterKeyDown = (
    evt: React.KeyboardEvent<HTMLElement>,
    pc: PcRecord
  ): void => {
    if (evt.key === "Enter" || evt.key === " ") {
      evt.preventDefault();
      onSelectCharacter?.(pc);
    }
  };

  const headerTitle = isChronicle
    ? t("shelf.chronicle.title")
    : activeTab === "characters"
    ? t("shelf.characters.title")
    : t("shelf.notebooks.title");

  const headerSubtitle = isChronicle
    ? t("shelf.chronicle.subtitle")
    : activeTab === "characters"
    ? t("shelf.characters.subtitle")
    : t("shelf.notebooks.subtitle");

  return (
    <div
      className={
        isChronicle
          ? "rvh-shelf-root rvh-shelf-root--chronicle"
          : "rvh-shelf-root rvh-shelf-root--notebooks"
      }
    >
      <header className="rvh-shelf-header">
        <div className="rvh-shelf-header-copy">
          <div className="rvh-shelf-eyebrow">
            {isChronicle ? (
              <IconFeather size={14} />
            ) : (
              <IconBookMarked size={14} />
            )}
            <span>
              {isChronicle
                ? t("nav.modeChronicle")
                : t("nav.modeNotebooks")}
            </span>
          </div>
          <h1 className="rvh-shelf-title">{headerTitle}</h1>
          <p className="rvh-shelf-subtitle">{headerSubtitle}</p>
        </div>

        <div className="rvh-shelf-header-actions">
          {utilityActions && (
            <div className="rvh-shelf-utility-actions">{utilityActions}</div>
          )}
        </div>
      </header>

      {/* ================= CHARACTER JOURNALS SHELF ================= */}
      {!isChronicle && activeTab === "characters" ? (
        characterItems.length === 0 ? (
          <div className="rvh-shelf-empty">
            <div className="rvh-empty-hero-card">
              <div className="rvh-empty-emblem">
                <IconShield size={28} />
              </div>
              <h2>{t("shelf.characters.emptyTitle")}</h2>
              <p>{t("shelf.characters.emptyBody")}</p>
              <div className="rvh-empty-actions">
                {onCreateCharacter && (
                  <button
                    type="button"
                    className="rvh-btn rvh-btn--primary"
                    onClick={onCreateCharacter}
                  >
                    <IconPlus size={14} />
                    <span>{t("shelf.characters.createCta")}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="rvh-shelf-grid">
            {characterItems.map((item, idx) => {
              const {
                pc,
                config,
                coverImageUrl,
                linkedCampaign,
                sessionsCount,
                satelliteCount,
              } = item;

              const titleId = `rvh-shelf-char-${slugify(pc.title)}-${idx}`;
              const classSubtitle = [
                pc.className,
                pc.level !== undefined
                  ? t("party.levelShort", { level: pc.level })
                  : undefined,
              ]
                .filter(Boolean)
                .join(" · ");

              const eyebrow =
                linkedCampaign?.title ||
                pc.campaign ||
                t("shelf.characters.journalBadge");

              const notesTotal = satelliteCount + 1;
              const notesLabel =
                notesTotal === 1
                  ? t("shelf.count.noteSingular", { count: notesTotal })
                  : t("shelf.count.notePlural", { count: notesTotal });
              const sessionsLabel =
                sessionsCount === 1
                  ? t("shelf.count.sessionSingular", { count: sessionsCount })
                  : t("shelf.count.sessionPlural", { count: sessionsCount });

              const footer = (
                <span>
                  {notesLabel} · {sessionsLabel}
                </span>
              );

              return (
                <article
                  key={pc.path}
                  role="button"
                  tabIndex={0}
                  className={[
                    "rvh-shelf-book-card",
                    "rvh-shelf-book-card--character",
                    `rvh-cover-corners--${config.cornerStyle}`,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  data-corners={config.cornerStyle}
                  style={
                    {
                      "--rvh-grimoire-cover": config.coverColor,
                    } as React.CSSProperties
                  }
                  onClick={() => onSelectCharacter?.(pc)}
                  onKeyDown={(evt) => handleCharacterKeyDown(evt, pc)}
                  aria-labelledby={titleId}
                >
                  {onTogglePinCharacter && (
                    <button
                      type="button"
                      className={
                        defaultTarget?.pcPath === pc.path
                          ? "rvh-shelf-pin-btn rvh-shelf-pin-btn--active"
                          : "rvh-shelf-pin-btn"
                      }
                      onClick={(evt) => {
                        evt.stopPropagation();
                        onTogglePinCharacter(pc);
                      }}
                      title={
                        defaultTarget?.pcPath === pc.path
                          ? t("pin.bookPinned")
                          : t("pin.bookDefault")
                      }
                      aria-pressed={defaultTarget?.pcPath === pc.path}
                    >
                      <IconPin size={13} />
                    </button>
                  )}

                  {onCustomizeCharacter && (
                    <button
                      type="button"
                      className="rvh-shelf-customize-btn"
                      onClick={(evt) => {
                        evt.stopPropagation();
                        onCustomizeCharacter(pc);
                      }}
                      title={t("grimoire.customizeCover")}
                    >
                      <IconPalette size={13} />
                    </button>
                  )}

                  <div
                    className={
                      coverImageUrl
                        ? "rvh-shelf-book-3d rvh-shelf-book-3d--custom-image"
                        : "rvh-shelf-book-3d"
                    }
                  >
                    <GrimoireCoverArt
                      variant="shelf"
                      config={config}
                      coverImageUrl={coverImageUrl}
                      eyebrow={eyebrow}
                      title={pc.title}
                      titleId={titleId}
                      subtitle={classSubtitle || pc.player}
                      footer={footer}
                    />
                  </div>

                  <div className="rvh-shelf-plinth rvh-shelf-plinth--minimal">
                    <div className="rvh-shelf-plinth-title">{pc.title}</div>
                    {(linkedCampaign?.title || pc.campaign) && (
                      <div className="rvh-shelf-plinth-sub">
                        {linkedCampaign?.title || pc.campaign}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : /* ================= CAMPAIGN NOTEBOOKS / CHRONICLES SHELF ================= */
      campaignItems.length === 0 ? (
        <div className="rvh-shelf-empty">
          <div className="rvh-empty-hero-card">
            <div className="rvh-empty-emblem">
              {isChronicle ? (
                <IconFeather size={28} />
              ) : (
                <IconBookOpen size={28} />
              )}
            </div>
            <h2>{t("shelf.emptyTitle")}</h2>
            <p>{t("shelf.emptyBody")}</p>
            <div className="rvh-empty-actions">
              <button
                type="button"
                className="rvh-btn rvh-btn--primary"
                onClick={onCreateCampaign}
              >
                <IconPlus size={14} />
                <span>{t("action.createCampaign")}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rvh-shelf-grid">
          {campaignItems.map((item) => {
            const {
              campaign,
              config,
              coverImageUrl,
              sessionsCount,
              npcsCount,
              locationsCount,
              chronicleStats,
            } = item;

            const titleId = `rvh-shelf-title-${campaign.slug}`;
            const coverSubtitle = isChronicle
              ? chronicleStats.chapterCount === 1
                ? t("shelf.chronicle.coverSubtitleSingular")
                : chronicleStats.chapterCount > 1
                ? t("shelf.chronicle.coverSubtitle", {
                    chapters: chronicleStats.chapterCount,
                  })
                : campaign.setting || campaign.system
              : campaign.setting || campaign.system;

            const sessionsLabel =
              sessionsCount === 1
                ? t("shelf.count.sessionSingular", { count: sessionsCount })
                : t("shelf.count.sessionPlural", { count: sessionsCount });
            const npcsLabel =
              npcsCount === 1
                ? t("shelf.count.npcSingular", { count: npcsCount })
                : t("shelf.count.npcPlural", { count: npcsCount });
            const locationsLabel =
              locationsCount === 1
                ? t("shelf.count.locationSingular", { count: locationsCount })
                : t("shelf.count.locationPlural", { count: locationsCount });

            const footer = isChronicle ? (
              chronicleStats.chapterCount > 0 ? (
                <span>
                  {t("shelf.chronicle.words", {
                    words: chronicleStats.totalWords,
                  })}{" "}
                  · ~{chronicleStats.readingMinutes} min
                </span>
              ) : (
                <span>{t("shelf.chronicle.noChaptersBadge")}</span>
              )
            ) : (
              <span>
                {sessionsLabel} · {npcsLabel} · {locationsLabel}
              </span>
            );

            const hideCoverText =
              Boolean(coverImageUrl) && config.coverImageShowText === false;

            return (
              <article
                key={campaign.path}
                role="button"
                tabIndex={0}
                className={[
                  "rvh-shelf-book-card",
                  isChronicle
                    ? "rvh-shelf-book-card--chronicle"
                    : "rvh-shelf-book-card--notebook",
                  `rvh-cover-corners--${config.cornerStyle}`,
                ].join(" ")}
                data-corners={config.cornerStyle}
                style={
                  {
                    "--rvh-grimoire-cover": config.coverColor,
                  } as React.CSSProperties
                }
                onClick={() => onSelectCampaign(campaign)}
                onKeyDown={(evt) => handleCampaignKeyDown(evt, campaign)}
                aria-labelledby={titleId}
              >
                {onTogglePinCampaign && (
                  <button
                    type="button"
                    className={
                      !defaultTarget?.pcPath &&
                      defaultTarget?.campaignSlug === campaign.slug
                        ? "rvh-shelf-pin-btn rvh-shelf-pin-btn--active"
                        : "rvh-shelf-pin-btn"
                    }
                    onClick={(evt) => {
                      evt.stopPropagation();
                      onTogglePinCampaign(campaign);
                    }}
                    title={
                      !defaultTarget?.pcPath &&
                      defaultTarget?.campaignSlug === campaign.slug
                        ? t("pin.bookPinned")
                        : t("pin.bookDefault")
                    }
                    aria-pressed={
                      !defaultTarget?.pcPath &&
                      defaultTarget?.campaignSlug === campaign.slug
                    }
                  >
                    <IconPin size={13} />
                  </button>
                )}

                {onCustomizeCampaign && (
                  <button
                    type="button"
                    className="rvh-shelf-customize-btn"
                    onClick={(evt) => {
                      evt.stopPropagation();
                      onCustomizeCampaign(campaign);
                    }}
                    title={t("grimoire.customizeCover")}
                  >
                    <IconPalette size={13} />
                  </button>
                )}

                <div
                  className={
                    coverImageUrl
                      ? "rvh-shelf-book-3d rvh-shelf-book-3d--custom-image"
                      : "rvh-shelf-book-3d"
                  }
                >
                  <GrimoireCoverArt
                    variant="shelf"
                    config={config}
                    coverImageUrl={coverImageUrl}
                    isChronicle={isChronicle}
                    eyebrow={
                      isChronicle
                        ? t("chronicle.toc.subtitle")
                        : campaign.system
                    }
                    title={campaign.title}
                    titleId={titleId}
                    subtitle={coverSubtitle}
                    footer={footer}
                  />
                </div>

                <div className="rvh-shelf-plinth">
                  {hideCoverText && (
                    <div className="rvh-shelf-plinth-title">{campaign.title}</div>
                  )}
                  <div className="rvh-shelf-plinth-meta">
                    <span className="rvh-shelf-plinth-role">
                      {t(`role.${campaign.role}`)}
                    </span>
                    <span className="rvh-shelf-plinth-cta">
                      {isChronicle
                        ? t("shelf.chronicle.openCta")
                        : t("shelf.notebooks.openCta")}{" "}
                      →
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
