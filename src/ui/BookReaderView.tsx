import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normalizeEntityName } from "../data/schema";
import { formatDisplayDate } from "../i18n/index";
import {
  extractPageImageRefs,
  extractPageMentions,
  filterGmSecrets,
  getSessionBriefMarkdown,
  groupSessionsByAct,
  hasGmSecrets,
  hasSessionChronicle,
  parseSessionLayers,
  type SessionBriefMode,
} from "../data/sessionLayers";
import type {
  AnyEntityRecord,
  CampaignRecord,
  SessionRecord,
} from "../data/types";
import { useHub } from "./HubContext";
import {
  IconBookOpen,
  IconChevronLeft,
  IconChevronRight,
  IconExternalLink,
  IconEyeOff,
  IconFeather,
  IconImage,
  IconLayers,
  IconMap,
  IconMapPin,
  IconMusic,
  IconPanelLeft,
  IconPanelRight,
  IconPlus,
  IconSearch,
} from "./icons";
import { Lightbox } from "./Lightbox";
import { LoreDrawer, type LoreDrawerTab } from "./LoreDrawer";
import { MarkdownBody } from "./MarkdownBody";

interface BookReaderViewProps {
  campaign: CampaignRecord;
  sessions: SessionRecord[];
  initialSessionPath?: string;
  gmViewEnabled: boolean;
  onSelectSessionPath?: (sessionPath: string) => void;
  onOpenInNotebook?: (sessionPath?: string) => void;
  onReadInChronicle?: (sessionPath: string) => void;
  onOpenCreateSession: () => void;
}

export const BookReaderView: React.FC<BookReaderViewProps> = ({
  campaign,
  sessions,
  initialSessionPath,
  gmViewEnabled,
  onSelectSessionPath,
  onOpenInNotebook,
  onReadInChronicle,
  onOpenCreateSession,
}) => {
  const { index, lang, t, openNote, resolveImageSrc } = useHub();
  const hideSecrets = !gmViewEnabled;

  const sortedSessions = useMemo(
    () =>
      [...sessions].sort(
        (a, b) => a.number - b.number || a.title.localeCompare(b.title)
      ),
    [sessions]
  );

  const [activeSessionPath, setActiveSessionPath] = useState<string>(
    () => initialSessionPath ?? sortedSessions[0]?.path ?? ""
  );
  const [tocCollapsed, setTocCollapsed] = useState(false);
  const [tocSearch, setTocSearch] = useState("");
  const [briefMode, setBriefMode] = useState<SessionBriefMode>("brief");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerPinned, setDrawerPinned] = useState(true);
  const [drawerTab, setDrawerTab] = useState<LoreDrawerTab>("cited");
  const [inspectedPath, setInspectedPath] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);

  // Reset campaign-scoped defaults when switching campaigns
  useEffect(() => {
    setInspectedPath(null);
    setDrawerTab("cited");
    setTocSearch("");
  }, [campaign.slug, campaign.role]);

  // Sync active session when initialSessionPath changes or current session disappears
  useEffect(() => {
    if (
      initialSessionPath &&
      sortedSessions.some((s) => s.path === initialSessionPath)
    ) {
      setActiveSessionPath(initialSessionPath);
      return;
    }
    if (
      sortedSessions.length > 0 &&
      !sortedSessions.some((s) => s.path === activeSessionPath)
    ) {
      setActiveSessionPath(sortedSessions[0].path);
    }
  }, [initialSessionPath, sortedSessions, activeSessionPath]);

  const activeIndex = useMemo(
    () => sortedSessions.findIndex((s) => s.path === activeSessionPath),
    [sortedSessions, activeSessionPath]
  );

  const activeSession: SessionRecord | undefined =
    activeIndex >= 0 ? sortedSessions[activeIndex] : sortedSessions[0];

  const parsedLayers = useMemo(
    () => parseSessionLayers(activeSession?.rawBody ?? ""),
    [activeSession?.rawBody]
  );

  const availableBriefModes = useMemo<SessionBriefMode[]>(() => {
    if (!parsedLayers.hasLayers) return [];
    const modes: SessionBriefMode[] = [];
    if (parsedLayers.notes && parsedLayers.summary) {
      modes.push("brief");
    }
    if (parsedLayers.summary) modes.push("summary");
    if (parsedLayers.notes) modes.push("notes");
    return modes;
  }, [parsedLayers]);

  const sessionHasFullChronicle = useMemo(
    () => hasSessionChronicle(parsedLayers),
    [parsedLayers]
  );

  // Ensure selected brief mode exists on the current page
  useEffect(() => {
    if (availableBriefModes.length === 0) {
      if (briefMode !== "brief") setBriefMode("brief");
      return;
    }
    if (!availableBriefModes.includes(briefMode)) {
      setBriefMode(availableBriefModes[0]);
    }
  }, [availableBriefModes, briefMode]);

  const pageHasSecrets = useMemo(
    () => hasGmSecrets(activeSession?.rawBody ?? ""),
    [activeSession?.rawBody]
  );

  const renderedMarkdown = useMemo(() => {
    if (!activeSession) return "";
    const briefMd = getSessionBriefMarkdown(parsedLayers, briefMode);
    return filterGmSecrets(briefMd, hideSecrets);
  }, [activeSession, parsedLayers, briefMode, hideSecrets]);

  const campaignEntities = useMemo<AnyEntityRecord[]>(() => {
    const allowGm = !hideSecrets;
    const list: AnyEntityRecord[] = [
      ...index.npcs.filter(
        (n) => n.campaignSlug === campaign.slug && (allowGm || !n.gmOnly)
      ),
      ...index.pcs.filter((p) => p.campaignSlug === campaign.slug),
      ...index.locations.filter(
        (l) => l.campaignSlug === campaign.slug && (allowGm || !l.gmOnly)
      ),
      ...index.lore.filter(
        (l) => l.campaignSlug === campaign.slug && (allowGm || !l.gmOnly)
      ),
      ...index.items.filter(
        (i) => i.campaignSlug === campaign.slug && (allowGm || !i.gmOnly)
      ),
      ...index.monsters.filter(
        (m) =>
          (m.campaignSlug === campaign.slug ||
            m.campaigns.some(
              (c) =>
                normalizeEntityName(c) === normalizeEntityName(campaign.title)
            )) &&
          (allowGm || !m.gmOnly)
      ),
    ];
    return list;
  }, [index, campaign.slug, campaign.title, hideSecrets]);

  const mentions = useMemo(() => {
    if (!activeSession) {
      return { all: [], byType: {}, groups: [], totalCount: 0 };
    }
    const combinedSource = [
      ...activeSession.locations.map((loc) => `[[${loc}]]`),
      renderedMarkdown,
    ].join("\n");
    return extractPageMentions(
      combinedSource,
      campaignEntities,
      activeSession.path
    );
  }, [activeSession, renderedMarkdown, campaignEntities]);

  const pageImages = useMemo(() => {
    if (!activeSession) return [];
    const refs = extractPageImageRefs(
      renderedMarkdown,
      activeSession.cover,
      activeSession.gallery
    );
    const resolved: string[] = [];
    for (const ref of refs) {
      const url = resolveImageSrc(ref, activeSession.path);
      if (url && !resolved.includes(url)) {
        resolved.push(url);
      }
    }
    return resolved;
  }, [activeSession, renderedMarkdown, resolveImageSrc]);

  const filteredTocSessions = useMemo(() => {
    const q = tocSearch.trim().toLowerCase();
    if (!q) return sortedSessions;
    return sortedSessions.filter((s) =>
      [s.title, s.act, s.chapter, s.date, String(s.number), ...s.locations]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [sortedSessions, tocSearch]);

  const actGroups = useMemo(
    () => groupSessionsByAct(filteredTocSessions),
    [filteredTocSessions]
  );

  const inspectedEntity: AnyEntityRecord | null = useMemo(() => {
    if (!inspectedPath) return null;
    return index.byPath[inspectedPath] ?? null;
  }, [inspectedPath, index.byPath]);

  const selectSession = useCallback(
    (path: string) => {
      setActiveSessionPath(path);
      onSelectSessionPath?.(path);
      if (stageRef.current) {
        stageRef.current.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [onSelectSessionPath]
  );

  const handleInspectEntity = useCallback((entity: AnyEntityRecord) => {
    setInspectedPath(entity.path);
    setDrawerTab("inspect");
    setDrawerOpen(true);
  }, []);

  const handleInspectByName = useCallback(
    (rawTarget: string): boolean => {
      const clean = rawTarget.split("|")[0].split("#")[0].trim();
      const norm = normalizeEntityName(clean);
      if (!norm) return false;

      // Prefer entities belonging to the current campaign
      const direct = campaignEntities.find(
        (e) =>
          normalizeEntityName(e.title) === norm ||
          normalizeEntityName(e.fileName) === norm
      );
      if (direct) {
        handleInspectEntity(direct);
        return true;
      }

      // Fallback to vault-wide lookup
      const candidates = index.byName[norm];
      if (candidates && candidates.length > 0) {
        const preferred =
          candidates.find((c) => c.campaignSlug === campaign.slug) ??
          candidates[0];
        handleInspectEntity(preferred);
        return true;
      }

      return false;
    },
    [campaignEntities, index.byName, campaign.slug, handleInspectEntity]
  );

  const handleOpenLightbox = useCallback(
    (images: string[], startIndex: number, title: string) => {
      if (images.length === 0) return;
      setLightbox({ images, index: startIndex, title });
    },
    []
  );

  const handleOpenMap = useCallback(() => {
    if (!activeSession?.map) return;
    const mapRef = activeSession.map;
    const imgUrl = resolveImageSrc(mapRef, activeSession.path);
    if (imgUrl && /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(mapRef)) {
      handleOpenLightbox([imgUrl], 0, `${activeSession.title} — ${t("book.map")}`);
      return;
    }
    if (!handleInspectByName(mapRef)) {
      void openNote(mapRef);
    }
  }, [
    activeSession,
    resolveImageSrc,
    handleOpenLightbox,
    t,
    handleInspectByName,
    openNote,
  ]);

  if (sortedSessions.length === 0 || !activeSession) {
    return (
      <div className="rvh-book-empty">
        <div className="rvh-empty-hero-card">
          <div className="rvh-empty-emblem">
            <IconBookOpen size={30} />
          </div>
          <h2>{t("workspace.bookPreviewTitle")}</h2>
          <p>{t("workspace.noSessions")}</p>
          <div className="rvh-empty-actions">
            <button
              type="button"
              className="rvh-btn rvh-btn--primary"
              onClick={onOpenCreateSession}
            >
              <IconPlus size={14} />
              <span>{t("book.newSession")}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentIdx = activeIndex >= 0 ? activeIndex : 0;
  const prevSession = currentIdx > 0 ? sortedSessions[currentIdx - 1] : null;
  const nextSession =
    currentIdx < sortedSessions.length - 1
      ? sortedSessions[currentIdx + 1]
      : null;
  const progressPct = Math.round(
    ((currentIdx + 1) / sortedSessions.length) * 100
  );

  const showSceneBar =
    activeSession.locations.length > 0 ||
    pageImages.length > 0 ||
    Boolean(activeSession.playlist) ||
    Boolean(activeSession.map);

  const briefModeLabel = (mode: SessionBriefMode): string => {
    switch (mode) {
      case "summary":
        return t("book.layer.summary");
      case "notes":
        return t("book.layer.notes");
      case "brief":
      default:
        return t("book.layer.brief");
    }
  };

  const bookClasses = [
    "rvh-book-layout",
    tocCollapsed ? "rvh-book-layout--toc-collapsed" : "",
    !drawerOpen ? "rvh-book-layout--drawer-closed" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={bookClasses}>
      {/* Left Column: Collapsible Table of Contents */}
      {!tocCollapsed && (
        <aside className="rvh-book-toc" aria-label={t("book.toc")}>
          <div className="rvh-book-toc-header">
            <div className="rvh-book-toc-title">
              <IconBookOpen size={14} />
              <span>{t("book.toc")}</span>
            </div>
            <button
              type="button"
              className="rvh-icon-btn rvh-icon-btn--sm"
              onClick={() => setTocCollapsed(true)}
              title={t("book.collapseToc")}
              aria-label={t("book.collapseToc")}
            >
              <IconPanelLeft size={14} />
            </button>
          </div>

          <div className="rvh-book-progress-box">
            <div className="rvh-book-progress-meta">
              <span>
                {t("book.progress", {
                  current: currentIdx + 1,
                  total: sortedSessions.length,
                })}
              </span>
              <span>{progressPct}%</span>
            </div>
            <div className="rvh-book-progress-track">
              <div
                className="rvh-book-progress-fill"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="rvh-book-toc-search">
            <IconSearch size={13} />
            <input
              type="text"
              value={tocSearch}
              placeholder={t("book.searchPages")}
              onChange={(e) => setTocSearch(e.target.value)}
            />
          </div>

          <div className="rvh-book-toc-list">
            {actGroups.length === 0 ? (
              <p className="rvh-muted-copy rvh-toc-empty">
                {t("book.emptyFiltered")}
              </p>
            ) : (
              actGroups.map((group, gIdx) => (
                <div
                  key={group.act ?? `flat-${gIdx}`}
                  className="rvh-toc-act-group"
                >
                  {group.act && (
                    <div className="rvh-toc-act-heading">{group.act}</div>
                  )}
                  {group.sessions.map((session) => {
                    const isActive = session.path === activeSession.path;
                    const numBadge = String(session.number || 0).padStart(2, "0");
                    return (
                      <button
                        key={session.path}
                        type="button"
                        className={
                          isActive
                            ? "rvh-toc-item rvh-toc-item--active"
                            : "rvh-toc-item"
                        }
                        onClick={() => selectSession(session.path)}
                      >
                        <span className="rvh-toc-num">{numBadge}</span>
                        <span className="rvh-toc-item-body">
                          <span className="rvh-toc-item-title">
                            {session.title}
                          </span>
                          {(session.chapter || session.date) && (
                            <span className="rvh-toc-item-sub">
                              {[
                                session.chapter,
                                session.date
                                  ? formatDisplayDate(session.date, lang)
                                  : undefined,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          <div className="rvh-book-toc-footer">
            <button
              type="button"
              className="rvh-btn rvh-btn--primary rvh-btn--full"
              onClick={onOpenCreateSession}
            >
              <IconPlus size={14} />
              <span>{t("book.newSession")}</span>
            </button>
          </div>
        </aside>
      )}

      {/* Center Column: Editorial Book Page */}
      <div className="rvh-book-stage" ref={stageRef}>
        {/* Sticky Page Utility Bar */}
        <div className="rvh-book-topbar">
          <div className="rvh-book-topbar-left">
            {tocCollapsed && (
              <button
                type="button"
                className="rvh-icon-btn"
                onClick={() => setTocCollapsed(false)}
                title={t("book.expandToc")}
                aria-label={t("book.expandToc")}
              >
                <IconPanelLeft size={15} />
              </button>
            )}

            {availableBriefModes.length > 1 && (
              <div
                className="rvh-segmented rvh-layer-switcher"
                role="tablist"
                aria-label={t("notebooklm.layers")}
              >
                <span className="rvh-layer-icon" aria-hidden="true">
                  <IconLayers size={13} />
                </span>
                {availableBriefModes.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={briefMode === mode}
                    className={
                      briefMode === mode
                        ? "rvh-seg-btn rvh-seg-btn--active"
                        : "rvh-seg-btn"
                    }
                    onClick={() => setBriefMode(mode)}
                  >
                    {briefModeLabel(mode)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rvh-book-topbar-right">
            {onOpenInNotebook && (
              <button
                type="button"
                className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                onClick={() => onOpenInNotebook(activeSession.path)}
              >
                <IconBookOpen size={13} />
                <span>{t("book.openInNotebook")}</span>
              </button>
            )}

            <button
              type="button"
              className="rvh-btn rvh-btn--secondary rvh-btn--sm"
              onClick={() => void openNote(activeSession.path)}
            >
              <IconExternalLink size={13} />
              <span>{t("action.openNote")}</span>
            </button>

            <button
              type="button"
              className={
                drawerOpen
                  ? "rvh-btn rvh-btn--secondary rvh-btn--sm rvh-btn--drawer-open"
                  : "rvh-btn rvh-btn--ghost rvh-btn--sm"
              }
              onClick={() => setDrawerOpen((prev) => !prev)}
              title={drawerOpen ? t("book.closeDrawer") : t("book.openDrawer")}
            >
              <IconPanelRight size={13} />
              <span>{t("book.drawer.title")}</span>
              <span className="rvh-tab-count">{mentions.totalCount}</span>
            </button>
          </div>
        </div>

        {/* Editorial Manuscript Sheet */}
        <article className="rvh-book-page">
          <header className="rvh-book-page-header">
            <div className="rvh-book-page-eyebrow">
              <span className="rvh-book-chapter-num">
                {activeSession.chapter
                  ? activeSession.chapter
                  : `${t("entityType.session")} ${String(activeSession.number || 0).padStart(2, "0")}`}
              </span>
              {activeSession.act && (
                <>
                  <span className="rvh-dot">·</span>
                  <span>{activeSession.act}</span>
                </>
              )}
              {activeSession.date && (
                <>
                  <span className="rvh-dot">·</span>
                  <span>{formatDisplayDate(activeSession.date, lang)}</span>
                </>
              )}
            </div>
            <h2 className="rvh-book-page-title">{activeSession.title}</h2>
            <div className="rvh-book-ornament" aria-hidden="true" />
          </header>

          {/* Scene Context Bar */}
          {showSceneBar && (
            <div className="rvh-scene-bar">
              <div className="rvh-scene-bar-group">
                {activeSession.locations.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    className="rvh-link-pill"
                    onClick={() => handleInspectByName(loc)}
                  >
                    <IconMapPin size={11} />
                    <span>{loc}</span>
                  </button>
                ))}

                {activeSession.playlist && (
                  <a
                    href={activeSession.playlist}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rvh-scene-action-pill"
                  >
                    <IconMusic size={12} />
                    <span>{t("book.playlist")}</span>
                  </a>
                )}

                {activeSession.map && (
                  <button
                    type="button"
                    className="rvh-scene-action-pill"
                    onClick={handleOpenMap}
                  >
                    <IconMap size={12} />
                    <span>{t("book.map")}</span>
                  </button>
                )}
              </div>

              {pageImages.length > 0 && (
                <div className="rvh-scene-thumbs">
                  {pageImages.slice(0, 4).map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      className="rvh-scene-thumb"
                      onClick={() =>
                        handleOpenLightbox(pageImages, idx, activeSession.title)
                      }
                      title={t("book.sceneGallery")}
                    >
                      <img src={url} alt="" />
                      <span className="rvh-scene-thumb-badge">
                        <IconImage size={10} />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {pageHasSecrets && hideSecrets && (
            <div className="rvh-book-secrets-banner">
              <IconEyeOff size={13} />
              <span>{t("book.secretsHiddenNotice")}</span>
            </div>
          )}

          {/* Native MarkdownRenderer Body (Anotações + Resumo ONLY) */}
          <div className="rvh-book-prose">
            {renderedMarkdown.trim().length > 0 ? (
              <MarkdownBody
                markdown={renderedMarkdown}
                sourcePath={activeSession.path}
                className="rvh-book-markdown"
                onInternalLinkClick={handleInspectByName}
              />
            ) : (
              <p className="rvh-muted-copy">{t("book.briefEmptyFallback")}</p>
            )}

            {sessionHasFullChronicle && onReadInChronicle && (
              <div className="rvh-book-chronicle-cta">
                <div className="rvh-book-chronicle-cta-copy">
                  <span className="rvh-book-chronicle-cta-icon">
                    <IconFeather size={16} />
                  </span>
                  <div>
                    <strong>{t("nav.modeChronicle")}</strong>
                    <p>{t("book.readFullInChronicleDesc")}</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="rvh-btn rvh-btn--primary rvh-book-chronicle-cta-btn"
                  onClick={() => onReadInChronicle(activeSession.path)}
                >
                  <IconFeather size={14} />
                  <span>{t("book.readFullInChronicle")}</span>
                </button>
              </div>
            )}
          </div>

          {/* Editorial Footer Pagination */}
          <footer className="rvh-book-pagination">
            {prevSession ? (
              <button
                type="button"
                className="rvh-book-nav-btn"
                onClick={() => selectSession(prevSession.path)}
              >
                <IconChevronLeft size={16} />
                <span className="rvh-book-nav-meta">
                  <span className="rvh-book-nav-dir">
                    {t("book.prevSession")}
                  </span>
                  <span className="rvh-book-nav-title">
                    {String(prevSession.number || 0).padStart(2, "0")} ·{" "}
                    {prevSession.title}
                  </span>
                </span>
              </button>
            ) : (
              <div />
            )}

            <span className="rvh-book-page-counter">
              {t("book.progress", {
                current: currentIdx + 1,
                total: sortedSessions.length,
              })}
            </span>

            {nextSession ? (
              <button
                type="button"
                className="rvh-book-nav-btn rvh-book-nav-btn--next"
                onClick={() => selectSession(nextSession.path)}
              >
                <span className="rvh-book-nav-meta">
                  <span className="rvh-book-nav-dir">
                    {t("book.nextSession")}
                  </span>
                  <span className="rvh-book-nav-title">
                    {String(nextSession.number || 0).padStart(2, "0")} ·{" "}
                    {nextSession.title}
                  </span>
                </span>
                <IconChevronRight size={16} />
              </button>
            ) : (
              <div />
            )}
          </footer>
        </article>
      </div>

      {/* Right Column: Pinnable & Collapsible Lore Drawer */}
      {drawerOpen && (
        <LoreDrawer
          campaign={campaign}
          mentions={mentions}
          inspectedEntity={inspectedEntity}
          activeTab={drawerTab}
          pinned={drawerPinned}
          onChangeTab={setDrawerTab}
          onTogglePin={() => setDrawerPinned((prev) => !prev)}
          onClose={() => setDrawerOpen(false)}
          onInspectEntity={handleInspectEntity}
          onInspectByName={handleInspectByName}
          onOpenLightbox={handleOpenLightbox}
        />
      )}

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
