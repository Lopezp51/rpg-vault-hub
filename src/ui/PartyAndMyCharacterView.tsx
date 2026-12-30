import React, { useEffect, useMemo, useState } from "react";
import type { TFile } from "obsidian";
import type { CampaignRecord, PcRecord, SatelliteNote } from "../data/types";
import { useHub } from "./HubContext";
import {
  IconCheck,
  IconExternalLink,
  IconFileText,
  IconHeartPulse,
  IconImage,
  IconPlus,
  IconQuote,
  IconShield,
  IconSparkles,
  IconUsers,
  NpcStatusIcon,
} from "./icons";
import { Lightbox } from "./Lightbox";
import { MarkdownBody } from "./MarkdownBody";

interface PartyAndMyCharacterViewProps {
  campaign: CampaignRecord;
  onOpenCreatePc: () => void;
}

const ABILITY_LABELS: Record<
  "str" | "dex" | "con" | "int" | "wis" | "cha",
  string
> = {
  str: "STR",
  dex: "DEX",
  con: "CON",
  int: "INT",
  wis: "WIS",
  cha: "CHA",
};

function formatMod(mod: number): string {
  return mod >= 0 ? `+${mod}` : String(mod);
}

function stripFrontmatter(raw: string): string {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim();
}

export const PartyAndMyCharacterView: React.FC<PartyAndMyCharacterViewProps> = ({
  campaign,
  onOpenCreatePc,
}) => {
  const {
    app,
    index,
    settings,
    t,
    openEntity,
    openEntityByName,
    openNote,
    resolveImageSrc,
  } = useHub();

  const campaignPcs = useMemo(
    () => index.pcs.filter((p) => p.campaignSlug === campaign.slug),
    [index.pcs, campaign.slug]
  );

  const myCharacters = useMemo(
    () => campaignPcs.filter((p) => p.isMine),
    [campaignPcs]
  );

  const companions = useMemo(
    () => campaignPcs.filter((p) => !p.isMine),
    [campaignPcs]
  );

  const [selectedMinePath, setSelectedMinePath] = useState<string>(
    () => myCharacters[0]?.path ?? ""
  );
  const [activeSubTab, setActiveSubTab] = useState<string>("dossier");
  const [satelliteContent, setSatelliteContent] = useState<string>("");
  const [loadingSatellite, setLoadingSatellite] = useState<boolean>(false);
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  useEffect(() => {
    if (
      myCharacters.length > 0 &&
      !myCharacters.some((c) => c.path === selectedMinePath)
    ) {
      setSelectedMinePath(myCharacters[0].path);
      setActiveSubTab("dossier");
    }
  }, [myCharacters, selectedMinePath]);

  const activeMine: PcRecord | undefined = useMemo(
    () =>
      myCharacters.find((c) => c.path === selectedMinePath) ?? myCharacters[0],
    [myCharacters, selectedMinePath]
  );

  const activeSatellite: SatelliteNote | undefined = useMemo(() => {
    if (!activeMine || activeSubTab === "dossier") return undefined;
    return activeMine.satelliteNotes.find((n) => n.path === activeSubTab);
  }, [activeMine, activeSubTab]);

  // Reset sub-tab if selected satellite no longer exists
  useEffect(() => {
    if (activeSubTab !== "dossier" && !activeSatellite) {
      setActiveSubTab("dossier");
    }
  }, [activeSubTab, activeSatellite]);

  // Load selected satellite note Markdown lazily
  useEffect(() => {
    if (!activeSatellite || activeSatellite.kind === "excalidraw") {
      setSatelliteContent("");
      setLoadingSatellite(false);
      return;
    }

    let cancelled = false;
    setLoadingSatellite(true);

    const abstract = app.vault.getAbstractFileByPath(activeSatellite.path);
    if (abstract && "extension" in abstract) {
      void app.vault
        .cachedRead(abstract as TFile)
        .then((raw) => {
          if (!cancelled) {
            setSatelliteContent(stripFrontmatter(raw));
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingSatellite(false);
        });
    } else {
      setSatelliteContent("");
      setLoadingSatellite(false);
    }

    return () => {
      cancelled = true;
    };
  }, [app, activeSatellite]);

  const mineGallery = useMemo(() => {
    if (!activeMine) return [];
    const urls: string[] = [];
    for (const ref of activeMine.gallery) {
      const resolved = resolveImageSrc(ref, activeMine.path);
      if (resolved && !urls.includes(resolved)) urls.push(resolved);
    }
    if (urls.length === 0 && activeMine.cover) {
      const resolved = resolveImageSrc(activeMine.cover, activeMine.path);
      if (resolved) urls.push(resolved);
    }
    return urls;
  }, [activeMine, resolveImageSrc]);

  if (campaignPcs.length === 0) {
    return (
      <div className="rvh-book-empty">
        <div className="rvh-empty-hero-card">
          <div className="rvh-empty-emblem">
            <IconShield size={30} />
          </div>
          <h2>{t("tab.party")}</h2>
          <p>{t("party.noParty")}</p>
          <div className="rvh-empty-actions">
            <button
              type="button"
              className="rvh-btn rvh-btn--primary"
              onClick={onOpenCreatePc}
            >
              <IconPlus size={14} />
              <span>{t("party.addPc")}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const satelliteIcon = (kind: SatelliteNote["kind"]): React.ReactNode => {
    switch (kind) {
      case "quotes":
        return <IconQuote size={13} />;
      case "reminders":
        return <IconCheck size={13} />;
      case "excalidraw":
        return <IconImage size={13} />;
      case "sheet":
        return <IconShield size={13} />;
      default:
        return <IconFileText size={13} />;
    }
  };

  return (
    <div className="rvh-party-view">
      {/* My Character Cockpit Spotlight */}
      {activeMine && (
        <section className="rvh-my-char-cockpit">
          <div className="rvh-my-char-top">
            {/* Portrait Column */}
            <div className="rvh-my-char-portrait-col">
              {mineGallery.length > 0 ? (
                <div className="rvh-my-char-portrait-wrap">
                  <img
                    src={mineGallery[0]}
                    alt={activeMine.title}
                    className="rvh-my-char-portrait"
                    onClick={() =>
                      setLightbox({
                        images: mineGallery,
                        index: 0,
                        title: activeMine.title,
                      })
                    }
                  />
                  <button
                    type="button"
                    className="rvh-studio-zoom-btn"
                    onClick={() =>
                      setLightbox({
                        images: mineGallery,
                        index: 0,
                        title: activeMine.title,
                      })
                    }
                  >
                    <IconImage size={12} />
                    <span>
                      {mineGallery.length > 1
                        ? `${t("modal.gallery")} (${mineGallery.length})`
                        : t("action.openGallery")}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="rvh-my-char-portrait-fallback">
                  <IconShield size={38} />
                </div>
              )}
            </div>

            {/* Identity & Stats Column */}
            <div className="rvh-my-char-info">
              <div className="rvh-my-char-badges">
                <span className="rvh-mine-pill">
                  <IconSparkles size={11} />
                  <span>{t("party.myCharacter")}</span>
                </span>
                <span
                  className={`rvh-status-pill rvh-status-pill--${activeMine.status}`}
                >
                  <NpcStatusIcon status={activeMine.status} size={11} />
                  <span>{t(`npcStatus.${activeMine.status}`)}</span>
                </span>
                {(activeMine.characterSheet || activeMine.characterId) && (
                  <span className="rvh-subtle-pill rvh-subtle-pill--solid">
                    <IconShield size={11} />
                    <span>
                      {t("characters.sheet5eBadge")}
                      {activeMine.sheetSummary?.edition
                        ? ` · ${t("party.edition", {
                            edition: activeMine.sheetSummary.edition,
                          })}`
                        : ""}
                    </span>
                  </span>
                )}
                {myCharacters.length > 1 && (
                  <div className="rvh-hero-switcher">
                    {myCharacters.map((mc) => (
                      <button
                        key={mc.path}
                        type="button"
                        className={
                          mc.path === activeMine.path
                            ? "rvh-switcher-pill rvh-switcher-pill--active"
                            : "rvh-switcher-pill"
                        }
                        onClick={() => {
                          setSelectedMinePath(mc.path);
                          setActiveSubTab("dossier");
                        }}
                      >
                        {mc.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <h2 className="rvh-my-char-name">{activeMine.title}</h2>
              <p className="rvh-my-char-subtitle">
                {[
                  activeMine.className || activeMine.sheetSummary?.classSummary,
                  activeMine.level !== undefined
                    ? t("party.levelShort", { level: activeMine.level })
                    : activeMine.sheetSummary?.level !== undefined
                    ? t("party.levelShort", {
                        level: activeMine.sheetSummary.level,
                      })
                    : undefined,
                  activeMine.sheetSummary?.race,
                  activeMine.player
                    ? `${t("modal.field.player")}: ${activeMine.player}`
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>

              {/* Combat & Sheet Summary Pills */}
              <div className="rvh-stat-pills-row">
                {(activeMine.level ?? activeMine.sheetSummary?.level) !==
                  undefined && (
                  <div className="rvh-stat-pill">
                    <span className="rvh-stat-pill-label">
                      {t("modal.field.level")}
                    </span>
                    <span className="rvh-stat-pill-val">
                      {activeMine.level ?? activeMine.sheetSummary?.level}
                    </span>
                  </div>
                )}

                {activeMine.sheetSummary?.hpMax !== undefined && (
                  <div className="rvh-stat-pill rvh-stat-pill--hp">
                    <span className="rvh-stat-pill-label">
                      <IconHeartPulse size={11} />
                      <span>{t("party.hp")}</span>
                    </span>
                    <span className="rvh-stat-pill-val">
                      {activeMine.sheetSummary.hpCurrent ??
                        activeMine.sheetSummary.hpMax}
                      /{activeMine.sheetSummary.hpMax}
                      {activeMine.sheetSummary.hpTemp
                        ? ` (+${activeMine.sheetSummary.hpTemp})`
                        : ""}
                    </span>
                  </div>
                )}

                {activeMine.sheetSummary?.ac !== undefined && (
                  <div className="rvh-stat-pill rvh-stat-pill--ac">
                    <span className="rvh-stat-pill-label">
                      <IconShield size={11} />
                      <span>{t("party.ac")}</span>
                    </span>
                    <span className="rvh-stat-pill-val">
                      {activeMine.sheetSummary.ac}
                    </span>
                  </div>
                )}

                {activeMine.stats &&
                  Object.entries(activeMine.stats).map(([k, v]) => (
                    <div key={k} className="rvh-stat-pill">
                      <span className="rvh-stat-pill-label">{k}</span>
                      <span className="rvh-stat-pill-val">{String(v)}</span>
                    </div>
                  ))}
              </div>

              {/* Optional 6-ability strip if sidecar includes abilities */}
              {activeMine.sheetSummary?.abilities && (
                <div className="rvh-abilities-strip">
                  {(
                    ["str", "dex", "con", "int", "wis", "cha"] as const
                  ).map((key) => {
                    const ab = activeMine.sheetSummary?.abilities?.[key];
                    if (!ab) return null;
                    return (
                      <div key={key} className="rvh-ability-chip">
                        <span className="rvh-ability-key">
                          {ABILITY_LABELS[key]}
                        </span>
                        <span className="rvh-ability-mod">
                          {formatMod(ab.mod)}
                        </span>
                        <span className="rvh-ability-score">{ab.score}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {activeMine.characterId && !settings.enableSheetSidecarRead && (
                <p className="rvh-muted-copy rvh-sheet-hint">
                  {t("party.sheetSidecarDisabled")}
                </p>
              )}

              {activeMine.factions.length > 0 && (
                <div className="rvh-pill-wrap">
                  {activeMine.factions.map((fac) => (
                    <button
                      key={fac}
                      type="button"
                      className="rvh-link-pill"
                      onClick={() => openEntityByName(fac, campaign.slug)}
                    >
                      {fac}
                    </button>
                  ))}
                </div>
              )}

              <div className="rvh-my-char-actions">
                {(activeMine.characterSheet || activeMine.characterId) && (
                  <button
                    type="button"
                    className="rvh-btn rvh-btn--primary"
                    onClick={() => void openNote(activeMine.path)}
                  >
                    <IconExternalLink size={14} />
                    <span>{t("action.openSheet5e")}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="rvh-btn rvh-btn--secondary"
                  onClick={() => openEntity(activeMine)}
                >
                  <span>{t("book.drawer.openModal")}</span>
                </button>
                {!(activeMine.characterSheet || activeMine.characterId) && (
                  <button
                    type="button"
                    className="rvh-btn rvh-btn--ghost"
                    onClick={() => void openNote(activeMine.path)}
                  >
                    <IconExternalLink size={14} />
                    <span>{t("action.openNote")}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Satellite Sub-Tabs Bar (Dossiê | Quotes | Lembretes | Evolução/Excalidraw) */}
          <div className="rvh-my-char-subtabs">
            <button
              type="button"
              className={
                activeSubTab === "dossier"
                  ? "rvh-subtab-btn rvh-subtab-btn--active"
                  : "rvh-subtab-btn"
              }
              onClick={() => setActiveSubTab("dossier")}
            >
              <IconFileText size={13} />
              <span>{t("party.tabDossier")}</span>
            </button>

            {activeMine.satelliteNotes.map((sat) => (
              <button
                key={sat.path}
                type="button"
                className={
                  activeSubTab === sat.path
                    ? "rvh-subtab-btn rvh-subtab-btn--active"
                    : "rvh-subtab-btn"
                }
                onClick={() => setActiveSubTab(sat.path)}
              >
                {satelliteIcon(sat.kind)}
                <span>{sat.title}</span>
              </button>
            ))}
          </div>

          {/* Active Sub-Tab Body */}
          <div className="rvh-my-char-panel">
            {activeSubTab === "dossier" ? (
              activeMine.rawBody.trim() ? (
                <MarkdownBody
                  markdown={activeMine.rawBody}
                  sourcePath={activeMine.path}
                />
              ) : (
                <p className="rvh-muted-copy">{t("modal.emptyBody")}</p>
              )
            ) : activeSatellite ? (
              <div className="rvh-satellite-panel">
                <div className="rvh-satellite-panel-head">
                  <div className="rvh-satellite-title">
                    {satelliteIcon(activeSatellite.kind)}
                    <h3>{activeSatellite.title}</h3>
                    <span className="rvh-subtle-pill">
                      {t(`party.satelliteKind.${activeSatellite.kind}`)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="rvh-btn rvh-btn--secondary rvh-btn--sm"
                    onClick={() => void openNote(activeSatellite.path)}
                  >
                    <IconExternalLink size={13} />
                    <span>
                      {activeSatellite.kind === "excalidraw"
                        ? t("party.openExcalidraw")
                        : t("action.openNote")}
                    </span>
                  </button>
                </div>

                {activeSatellite.kind === "excalidraw" ? (
                  <div className="rvh-empty-state-box">
                    <p>{t("party.excalidrawHint")}</p>
                    <button
                      type="button"
                      className="rvh-btn rvh-btn--primary"
                      onClick={() => void openNote(activeSatellite.path)}
                    >
                      <IconExternalLink size={14} />
                      <span>{t("party.openExcalidraw")}</span>
                    </button>
                  </div>
                ) : loadingSatellite ? (
                  <p className="rvh-muted-copy">{t("party.loadingSatellite")}</p>
                ) : satelliteContent ? (
                  <MarkdownBody
                    markdown={satelliteContent}
                    sourcePath={activeSatellite.path}
                  />
                ) : (
                  <p className="rvh-muted-copy">{t("modal.emptyBody")}</p>
                )}
              </div>
            ) : null}
          </div>
        </section>
      )}

      {/* Party Companions Grid */}
      <section className="rvh-party-companions">
        <div className="rvh-section-head">
          <div className="rvh-section-title-group">
            <IconUsers size={16} />
            <h3>{t("party.companions")}</h3>
            <span className="rvh-tab-count">{companions.length}</span>
          </div>
          <button
            type="button"
            className="rvh-btn rvh-btn--secondary rvh-btn--sm"
            onClick={onOpenCreatePc}
          >
            <IconPlus size={13} />
            <span>{t("party.addPc")}</span>
          </button>
        </div>

        {companions.length === 0 ? (
          <div className="rvh-empty-state-box">{t("party.noCompanions")}</div>
        ) : (
          <div className="rvh-companions-grid">
            {companions.map((pc) => {
              const coverSrc = resolveImageSrc(pc.cover, pc.path);
              return (
                <article
                  key={pc.path}
                  className="rvh-companion-card"
                  onClick={() => openEntity(pc)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openEntity(pc);
                    }
                  }}
                >
                  <div className="rvh-companion-card-top">
                    {coverSrc ? (
                      <img
                        src={coverSrc}
                        alt={pc.title}
                        className="rvh-companion-avatar"
                      />
                    ) : (
                      <div className="rvh-companion-avatar rvh-companion-avatar--fallback">
                        <IconShield size={22} />
                      </div>
                    )}
                    <div className="rvh-companion-head-text">
                      <div className="rvh-companion-title-row">
                        <h4>{pc.title}</h4>
                        <span
                          className={`rvh-status-pill rvh-status-pill--${pc.status}`}
                        >
                          <NpcStatusIcon status={pc.status} size={10} />
                          <span>{t(`npcStatus.${pc.status}`)}</span>
                        </span>
                      </div>
                      <p className="rvh-companion-meta">
                        {[
                          pc.className || pc.sheetSummary?.classSummary,
                          pc.level !== undefined
                            ? t("party.levelShort", { level: pc.level })
                            : undefined,
                          pc.player,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </div>

                  {/* Stats / Sheet Pills */}
                  <div className="rvh-pill-wrap">
                    {pc.sheetSummary?.hpMax !== undefined && (
                      <span className="rvh-mini-chip">
                        {t("party.hp")}{" "}
                        {pc.sheetSummary.hpCurrent ?? pc.sheetSummary.hpMax}/
                        {pc.sheetSummary.hpMax}
                      </span>
                    )}
                    {pc.sheetSummary?.ac !== undefined && (
                      <span className="rvh-mini-chip">
                        {t("party.ac")} {pc.sheetSummary.ac}
                      </span>
                    )}
                    {pc.stats &&
                      Object.entries(pc.stats).map(([k, v]) => (
                        <span key={k} className="rvh-mini-chip">
                          {k}: {String(v)}
                        </span>
                      ))}
                    {pc.factions.map((fac) => (
                      <span key={fac} className="rvh-tag-pill">
                        {fac}
                      </span>
                    ))}
                  </div>

                  {pc.bodyExcerpt && (
                    <p className="rvh-companion-excerpt">{pc.bodyExcerpt}</p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {lightbox && (
        <Lightbox
          images={lightbox.images}
          activeIndex={lightbox.index}
          title={lightbox.title}
          onChangeIndex={(nextIndex) =>
            setLightbox((prev) => (prev ? { ...prev, index: nextIndex } : null))
          }
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
};
