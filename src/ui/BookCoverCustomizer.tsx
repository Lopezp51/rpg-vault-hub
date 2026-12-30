import React, { useEffect, useMemo, useRef, useState } from "react";
import { extractDominantHexColors } from "../data/colorExtract";
import {
  COVER_COLOR_PRESETS,
  GRIMOIRE_CLASP_STYLES,
  GRIMOIRE_CORNER_STYLES,
  GRIMOIRE_EMBLEM_GROUPS,
  GRIMOIRE_EMBLEMS,
  GRIMOIRE_PAPER_STYLES,
  type GrimoireEmblemCategoryId,
} from "../data/grimoire";
import type {
  GrimoireClaspStyle,
  GrimoireConfig,
  GrimoireCornerStyle,
  GrimoireEmblem,
  GrimoirePaperStyle,
} from "../data/types";
import {
  importGrimoireCoverImage,
  listVaultImages,
} from "../services/imageOrganizerService";
import { GrimoireEmblemIcon } from "./GrimoireCoverArt";
import { useHub } from "./HubContext";
import {
  IconBookClosed,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconExternalLink,
  IconFolder,
  IconImage,
  IconPalette,
  IconPipette,
  IconSearch,
  IconSparkles,
} from "./icons";

export { GrimoireEmblemIcon };

const COVER_GUIDE_PATH =
  "assets/_templates/Guia - Capas de Grimório (Nano Banana).md";

interface BookCoverCustomizerProps {
  config: GrimoireConfig;
  ownerKind: "character" | "campaign";
  ownerSlug: string;
  sourcePath: string;
  saving: boolean;
  savedJustNow: boolean;
  hasChanges: boolean;
  eyedropperActive?: boolean;
  onToggleEyedropper?: () => void;
  onChange: (next: GrimoireConfig) => void;
  onSave: () => void;
  onClose: () => void;
}

const CORNER_SWATCH: Record<GrimoireCornerStyle, string> = {
  gold: "#d9b15f",
  bronze: "#b07645",
  silver: "#b8c0cc",
  none: "transparent",
};

function coverImageSortPriority(path: string): number {
  const lower = path.toLowerCase();
  if (lower.startsWith("assets/_capas/")) return 0;
  if (lower.startsWith("assets/_templates/")) return 1;
  return 2;
}

function findEmblemCategory(emblem: GrimoireEmblem): GrimoireEmblemCategoryId {
  for (const group of GRIMOIRE_EMBLEM_GROUPS) {
    if (group.emblems.includes(emblem)) return group.id;
  }
  return "classes";
}

export const BookCoverCustomizer: React.FC<BookCoverCustomizerProps> = ({
  config,
  ownerKind,
  ownerSlug,
  sourcePath,
  saving,
  savedJustNow,
  hasChanges,
  eyedropperActive = false,
  onToggleEyedropper,
  onChange,
  onSave,
  onClose,
}) => {
  const { app, t, resolveImageSrc, openNote } = useHub();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastCoverImageRef = useRef<string | undefined>(config.coverImage);

  const [studioMode, setStudioMode] = useState<"artwork" | "leather">(() =>
    config.coverImage ? "artwork" : "leather"
  );
  const [importing, setImporting] = useState(false);
  const [vaultPickerOpen, setVaultPickerOpen] = useState(false);
  const [vaultQuery, setVaultQuery] = useState("");
  const [vaultRefreshTick, setVaultRefreshTick] = useState(0);
  const [extractedColors, setExtractedColors] = useState<string[]>([]);
  const [emblemPickerOpen, setEmblemPickerOpen] = useState(false);
  const [emblemCategory, setEmblemCategory] = useState<GrimoireEmblemCategoryId>(
    () => findEmblemCategory(config.emblem)
  );

  useEffect(() => {
    lastCoverImageRef.current = config.coverImage;
    setStudioMode(config.coverImage ? "artwork" : "leather");
    setVaultPickerOpen(false);
    setEmblemPickerOpen(false);
    setEmblemCategory(findEmblemCategory(config.emblem));
  }, [sourcePath]);

  useEffect(() => {
    if (config.coverImage) {
      lastCoverImageRef.current = config.coverImage;
      setStudioMode("artwork");
    }
  }, [config.coverImage]);

  const patch = (partial: Partial<GrimoireConfig>): void => {
    onChange({ ...config, ...partial });
  };

  const hasCoverImage = Boolean(config.coverImage);
  const activeCoverUrl = useMemo(
    () => resolveImageSrc(config.coverImage, sourcePath),
    [resolveImageSrc, config.coverImage, sourcePath]
  );

  // Extract 6 dominant colors automatically from the active cover art
  useEffect(() => {
    if (!activeCoverUrl) {
      setExtractedColors([]);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      try {
        const w = 64;
        const h = 90;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        const palette = extractDominantHexColors(data, 6);
        if (!cancelled) {
          setExtractedColors(palette);
        }
      } catch {
        if (!cancelled) setExtractedColors([]);
      }
    };
    img.onerror = () => {
      if (!cancelled) setExtractedColors([]);
    };
    img.src = activeCoverUrl;
    return () => {
      cancelled = true;
    };
  }, [activeCoverUrl]);

  const hasGuideNote = useMemo(
    () => Boolean(app.vault.getAbstractFileByPath(COVER_GUIDE_PATH)),
    [app]
  );

  const vaultImages = useMemo(() => {
    if (!vaultPickerOpen) return [];
    const all = listVaultImages(app, true);
    const query = vaultQuery.trim().toLowerCase();
    const filtered = query
      ? all.filter(
          (img) =>
            img.path.toLowerCase().includes(query) ||
            img.name.toLowerCase().includes(query)
        )
      : all;
    return filtered.sort((a, b) => {
      const pa = coverImageSortPriority(a.path);
      const pb = coverImageSortPriority(b.path);
      if (pa !== pb) return pa - pb;
      return b.mtime - a.mtime;
    });
  }, [app, vaultPickerOpen, vaultQuery, vaultRefreshTick]);

  const handleSelectCoverImage = (imagePath: string): void => {
    lastCoverImageRef.current = imagePath;
    setStudioMode("artwork");
    setVaultPickerOpen(false);
    onChange({
      ...config,
      coverImage: imagePath,
      coverImageShowText: false,
      coverImageShowSpine: false,
      coverImageShowFittings: false,
    });
  };

  const handleSwitchMode = (nextMode: "artwork" | "leather"): void => {
    setStudioMode(nextMode);
    if (nextMode === "leather") {
      if (eyedropperActive) {
        onToggleEyedropper?.();
      }
      if (config.coverImage) {
        lastCoverImageRef.current = config.coverImage;
        onChange({
          coverColor: config.coverColor,
          cornerStyle: config.cornerStyle,
          claspStyle: config.claspStyle,
          emblem: config.emblem,
          paperStyle: config.paperStyle,
        });
      }
    } else {
      if (!config.coverImage && lastCoverImageRef.current) {
        handleSelectCoverImage(lastCoverImageRef.current);
      } else if (!config.coverImage) {
        setVaultPickerOpen(true);
      }
    }
  };

  const handleFileChange = async (
    evt: React.ChangeEvent<HTMLInputElement>
  ): Promise<void> => {
    const file = evt.target.files?.[0];
    evt.target.value = "";
    if (!file) return;

    setImporting(true);
    try {
      const data = await file.arrayBuffer();
      const result = await importGrimoireCoverImage(app, {
        data,
        originalName: file.name,
        mimeType: file.type,
        kind: ownerKind,
        slug: ownerSlug,
      });
      handleSelectCoverImage(result.newPath);
      setVaultRefreshTick((n) => n + 1);
    } catch (err) {
      console.error("Failed to import grimoire cover image:", err);
    } finally {
      setImporting(false);
    }
  };

  const activeGroup =
    GRIMOIRE_EMBLEM_GROUPS.find((g) => g.id === emblemCategory) ??
    GRIMOIRE_EMBLEM_GROUPS[0];

  const coverBasename = config.coverImage
    ? config.coverImage.split("/").pop() ?? config.coverImage
    : "";

  return (
    <aside
      className="rvh-cover-studio"
      aria-labelledby="rvh-cover-studio-title"
    >
      <div className="rvh-cover-studio-header">
        <div className="rvh-cover-studio-title-wrap">
          <span className="rvh-cover-studio-icon">
            <IconPalette size={15} />
          </span>
          <div>
            <h3 id="rvh-cover-studio-title" className="rvh-cover-studio-title">
              {t("grimoire.customizer.title")}
            </h3>
          </div>
        </div>
        <button
          type="button"
          className="rvh-icon-btn rvh-icon-btn--sm rvh-studio-close-btn"
          onClick={onClose}
          title={t("action.close")}
          aria-label={t("action.close")}
        >
          <IconClose size={14} />
        </button>
      </div>

      {/* Primary 2-Mode Switcher: Custom Art vs. Standard Leather */}
      <div className="rvh-studio-mode-bar">
        <div
          className="rvh-segmented rvh-studio-mode-switch"
          role="tablist"
          aria-label={t("grimoire.customizer.title")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === "artwork"}
            className={
              studioMode === "artwork"
                ? "rvh-seg-btn rvh-seg-btn--active"
                : "rvh-seg-btn"
            }
            onClick={() => handleSwitchMode("artwork")}
          >
            <IconImage size={13} />
            <span>{t("grimoire.customizer.modeArtwork")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={studioMode === "leather"}
            className={
              studioMode === "leather"
                ? "rvh-seg-btn rvh-seg-btn--active"
                : "rvh-seg-btn"
            }
            onClick={() => handleSwitchMode("leather")}
          >
            <IconBookClosed size={13} />
            <span>{t("grimoire.customizer.modeLeather")}</span>
          </button>
        </div>
      </div>

      <div className="rvh-cover-studio-body">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="rvh-hidden-file-input"
          onChange={(e) => void handleFileChange(e)}
        />

        {studioMode === "artwork" ? (
          <>
            {/* 1. Custom Cover Image Picker */}
            <section className="rvh-studio-section">
              <div className="rvh-studio-label">
                {t("grimoire.customizer.modeArtwork")}
              </div>

              {hasCoverImage ? (
                <div className="rvh-studio-cover-preview-card">
                  <div className="rvh-studio-cover-thumb">
                    {activeCoverUrl ? (
                      <img src={activeCoverUrl} alt="" />
                    ) : (
                      <IconImage size={18} />
                    )}
                  </div>
                  <div className="rvh-studio-cover-meta">
                    <span
                      className="rvh-studio-cover-name"
                      title={config.coverImage}
                    >
                      {coverBasename}
                    </span>
                    <span
                      className="rvh-studio-cover-path"
                      title={config.coverImage}
                    >
                      {config.coverImage}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="rvh-studio-helper-note">
                  {t("grimoire.customizer.noCustomArt")}
                </p>
              )}

              <div className="rvh-studio-cover-actions">
                <button
                  type="button"
                  className="rvh-studio-action-btn rvh-studio-action-btn--primary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importing}
                >
                  <IconImage size={13} />
                  <span>
                    {importing
                      ? t("grimoire.customizer.importingCover")
                      : t("grimoire.customizer.importCover")}
                  </span>
                </button>
                <button
                  type="button"
                  className={
                    vaultPickerOpen
                      ? "rvh-studio-action-btn rvh-studio-action-btn--active"
                      : "rvh-studio-action-btn"
                  }
                  onClick={() => setVaultPickerOpen((prev) => !prev)}
                >
                  <IconFolder size={13} />
                  <span>{t("grimoire.customizer.pickFromVault")}</span>
                </button>
              </div>

              {vaultPickerOpen && (
                <div className="rvh-studio-vault-picker">
                  <div className="rvh-studio-vault-search">
                    <IconSearch size={12} />
                    <input
                      type="text"
                      value={vaultQuery}
                      placeholder={t(
                        "grimoire.customizer.vaultSearchPlaceholder"
                      )}
                      onChange={(e) => setVaultQuery(e.target.value)}
                    />
                  </div>

                  {vaultImages.length === 0 ? (
                    <p className="rvh-studio-vault-empty">
                      {t("grimoire.customizer.vaultNoImages")}
                    </p>
                  ) : (
                    <div className="rvh-studio-vault-grid">
                      {vaultImages.slice(0, 36).map((img) => {
                        const selected = config.coverImage === img.path;
                        const isTemplate = img.path
                          .toLowerCase()
                          .startsWith("assets/_templates/");
                        return (
                          <button
                            key={img.path}
                            type="button"
                            className={
                              selected
                                ? "rvh-studio-vault-item rvh-studio-vault-item--active"
                                : "rvh-studio-vault-item"
                            }
                            onClick={() => handleSelectCoverImage(img.path)}
                            title={img.path}
                          >
                            <span className="rvh-studio-vault-item-thumb">
                              <img src={img.previewUrl} alt="" />
                              {isTemplate && (
                                <span className="rvh-studio-vault-template-badge">
                                  {t("grimoire.customizer.templateBadge")}
                                </span>
                              )}
                            </span>
                            <span className="rvh-studio-vault-item-name">
                              {img.basename}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 2. Inner Binding Color (Extracted from Cover + Interactive Eyedropper + Free Picker) */}
            <section className="rvh-studio-section">
              <div className="rvh-studio-label-row">
                <div className="rvh-studio-label">
                  {t("grimoire.customizer.bindingColor")}
                </div>
                <span className="rvh-studio-hex-pill">
                  <span
                    className="rvh-studio-hex-dot"
                    style={{ backgroundColor: config.coverColor }}
                  />
                  <code>{config.coverColor.toUpperCase()}</code>
                </span>
              </div>
              <p className="rvh-studio-helper-note">
                {t("grimoire.customizer.bindingColorHint")}
              </p>

              {extractedColors.length > 0 && (
                <div className="rvh-studio-extracted-row">
                  <span className="rvh-studio-micro-label">
                    {t("grimoire.customizer.extractedPalette")}
                  </span>
                  <div className="rvh-studio-color-dots">
                    {extractedColors.map((hex) => {
                      const active =
                        config.coverColor.toLowerCase() === hex.toLowerCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          className={
                            active
                              ? "rvh-studio-color-dot rvh-studio-color-dot--active"
                              : "rvh-studio-color-dot"
                          }
                          style={{ backgroundColor: hex }}
                          onClick={() => patch({ coverColor: hex })}
                          title={hex.toUpperCase()}
                          aria-label={hex.toUpperCase()}
                          aria-pressed={active}
                        >
                          {active && <IconCheck size={12} />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rvh-studio-color-tools">
                {hasCoverImage && onToggleEyedropper && (
                  <button
                    type="button"
                    className={
                      eyedropperActive
                        ? "rvh-studio-action-btn rvh-studio-action-btn--primary"
                        : "rvh-studio-action-btn"
                    }
                    onClick={onToggleEyedropper}
                    aria-pressed={eyedropperActive}
                  >
                    <IconPipette size={13} />
                    <span>
                      {eyedropperActive
                        ? t("grimoire.customizer.pickingFromCover")
                        : t("grimoire.customizer.pickFromCover")}
                    </span>
                  </button>
                )}

                <label className="rvh-studio-color-input-btn">
                  <input
                    type="color"
                    value={config.coverColor}
                    onChange={(e) => patch({ coverColor: e.target.value })}
                    aria-label={t("grimoire.customizer.customColor")}
                  />
                  <span
                    className="rvh-studio-color-input-swatch"
                    style={{ backgroundColor: config.coverColor }}
                  />
                  <span>{t("grimoire.customizer.customColor")}</span>
                </label>
              </div>
            </section>
          </>
        ) : (
          <>
            {/* 1. Standard Leather Color */}
            <section className="rvh-studio-section">
              <div className="rvh-studio-label-row">
                <div className="rvh-studio-label">
                  {t("grimoire.customizer.leatherColor")}
                </div>
                <label
                  className="rvh-studio-inline-color-picker"
                  title={t("grimoire.customizer.customColor")}
                >
                  <input
                    type="color"
                    value={config.coverColor}
                    onChange={(e) => patch({ coverColor: e.target.value })}
                  />
                  <span
                    className="rvh-studio-hex-dot"
                    style={{ backgroundColor: config.coverColor }}
                  />
                  <code>{config.coverColor.toUpperCase()}</code>
                </label>
              </div>

              <div className="rvh-studio-swatch-grid">
                {COVER_COLOR_PRESETS.map((preset) => {
                  const active =
                    config.coverColor.toLowerCase() === preset.hex.toLowerCase();
                  const label = t(`grimoire.color.${preset.id}`);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={
                        active
                          ? "rvh-leather-swatch rvh-leather-swatch--active"
                          : "rvh-leather-swatch"
                      }
                      onClick={() => patch({ coverColor: preset.hex })}
                      title={label}
                      aria-pressed={active}
                    >
                      <span
                        className="rvh-leather-swatch-chip"
                        style={{ backgroundColor: preset.hex }}
                      >
                        {active && <IconCheck size={12} />}
                      </span>
                      <span className="rvh-leather-swatch-name">{label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Corner Fittings */}
            <section className="rvh-studio-section">
              <div className="rvh-studio-label">
                {t("grimoire.customizer.corners")}
              </div>
              <div className="rvh-studio-chip-row">
                {GRIMOIRE_CORNER_STYLES.map((corner: GrimoireCornerStyle) => {
                  const active = config.cornerStyle === corner;
                  return (
                    <button
                      key={corner}
                      type="button"
                      className={
                        active
                          ? "rvh-studio-chip rvh-studio-chip--active"
                          : "rvh-studio-chip"
                      }
                      onClick={() => patch({ cornerStyle: corner })}
                      aria-pressed={active}
                    >
                      {corner !== "none" && (
                        <span
                          className="rvh-studio-metal-dot"
                          style={{ backgroundColor: CORNER_SWATCH[corner] }}
                        />
                      )}
                      <span>{t(`grimoire.corner.${corner}`)}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3. Side Clasp / Buckle */}
            <section className="rvh-studio-section">
              <div className="rvh-studio-label">
                {t("grimoire.customizer.clasp")}
              </div>
              <div className="rvh-studio-chip-row rvh-studio-chip-row--wrap">
                {GRIMOIRE_CLASP_STYLES.map((clasp: GrimoireClaspStyle) => {
                  const active = config.claspStyle === clasp;
                  return (
                    <button
                      key={clasp}
                      type="button"
                      className={
                        active
                          ? "rvh-studio-chip rvh-studio-chip--active"
                          : "rvh-studio-chip"
                      }
                      onClick={() => patch({ claspStyle: clasp })}
                      aria-pressed={active}
                    >
                      <span>{t(`grimoire.clasp.${clasp}`)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* Shared Section: Grimoire Emblem (Appears on Leather Cover AND Inside Open Book Pages!) */}
        <section className="rvh-studio-section">
          <div className="rvh-studio-label">
            {t("grimoire.customizer.emblem")}
          </div>

          <button
            type="button"
            className={
              emblemPickerOpen
                ? "rvh-studio-emblem-trigger rvh-studio-emblem-trigger--open"
                : "rvh-studio-emblem-trigger"
            }
            onClick={() => setEmblemPickerOpen((prev) => !prev)}
            aria-expanded={emblemPickerOpen}
          >
            <span className="rvh-studio-emblem-trigger-icon">
              <GrimoireEmblemIcon emblem={config.emblem} size={18} />
            </span>
            <span className="rvh-studio-emblem-trigger-copy">
              <strong>{t(`grimoire.emblem.${config.emblem}`)}</strong>
              <span>
                {t("grimoire.customizer.changeEmblem")} (
                {GRIMOIRE_EMBLEMS.length})
              </span>
            </span>
            <IconChevronDown size={14} className="rvh-studio-emblem-caret" />
          </button>

          {emblemPickerOpen && (
            <div className="rvh-studio-emblem-drawer">
              <div
                className="rvh-studio-emblem-cats"
                role="tablist"
                aria-label={t("grimoire.customizer.emblem")}
              >
                {GRIMOIRE_EMBLEM_GROUPS.map((group) => (
                  <button
                    key={group.id}
                    type="button"
                    role="tab"
                    aria-selected={emblemCategory === group.id}
                    className={
                      emblemCategory === group.id
                        ? "rvh-studio-cat-tab rvh-studio-cat-tab--active"
                        : "rvh-studio-cat-tab"
                    }
                    onClick={() => setEmblemCategory(group.id)}
                  >
                    {t(`grimoire.customizer.emblemCat.${group.id}`)}
                  </button>
                ))}
              </div>

              <div className="rvh-studio-emblem-grid">
                {activeGroup.emblems.map((emblem: GrimoireEmblem) => {
                  const active = config.emblem === emblem;
                  const label = t(`grimoire.emblem.${emblem}`);
                  return (
                    <button
                      key={emblem}
                      type="button"
                      className={
                        active
                          ? "rvh-emblem-btn rvh-emblem-btn--active"
                          : "rvh-emblem-btn"
                      }
                      onClick={() => patch({ emblem })}
                      title={label}
                      aria-label={label}
                      aria-pressed={active}
                    >
                      <GrimoireEmblemIcon emblem={emblem} size={17} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Shared Section: Paper Style */}
        <section className="rvh-studio-section">
          <div className="rvh-studio-label">
            {t("grimoire.customizer.paper")}
          </div>
          <div className="rvh-studio-paper-grid">
            {GRIMOIRE_PAPER_STYLES.map((paper: GrimoirePaperStyle) => {
              const active = config.paperStyle === paper;
              return (
                <button
                  key={paper}
                  type="button"
                  className={
                    active
                      ? `rvh-paper-card rvh-paper-card--${paper} rvh-paper-card--active`
                      : `rvh-paper-card rvh-paper-card--${paper}`
                  }
                  onClick={() => patch({ paperStyle: paper })}
                  aria-pressed={active}
                >
                  <span className="rvh-paper-card-preview" aria-hidden="true">
                    Aa
                  </span>
                  <span className="rvh-paper-card-label">
                    {t(`grimoire.paper.${paper}`)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <div className="rvh-cover-studio-footer">
        <div className="rvh-studio-footer-meta">
          <span
            className={
              hasChanges
                ? "rvh-studio-save-status rvh-studio-save-status--dirty"
                : "rvh-studio-save-status"
            }
          >
            {saving ? (
              t("grimoire.customizer.saving")
            ) : hasChanges ? (
              t("grimoire.customizer.unsavedChanges")
            ) : savedJustNow ? (
              <>
                <IconCheck size={12} />
                <span>
                  {ownerKind === "character"
                    ? t("grimoire.customizer.savedCharacter")
                    : t("grimoire.customizer.saved")}
                </span>
              </>
            ) : ownerKind === "character" ? (
              t("grimoire.customizer.subtitleCharacter")
            ) : (
              t("grimoire.customizer.subtitle")
            )}
          </span>

          {studioMode === "artwork" && hasGuideNote && (
            <button
              type="button"
              className="rvh-studio-guide-link"
              onClick={() => void openNote(COVER_GUIDE_PATH)}
              title={t("grimoire.customizer.openGuide")}
            >
              <IconSparkles size={11} />
              <span>{t("grimoire.customizer.openGuide")}</span>
              <IconExternalLink size={10} />
            </button>
          )}
        </div>

        <div className="rvh-studio-footer-actions">
          <button
            type="button"
            className="rvh-btn rvh-btn--ghost rvh-btn--sm"
            onClick={onClose}
            disabled={saving}
          >
            {t("action.cancel")}
          </button>
          <button
            type="button"
            className="rvh-btn rvh-btn--primary rvh-btn--sm rvh-studio-save-btn"
            onClick={onSave}
            disabled={!hasChanges || saving}
          >
            <IconCheck size={13} />
            <span>
              {saving ? t("grimoire.customizer.saving") : t("action.save")}
            </span>
          </button>
        </div>
      </div>
    </aside>
  );
};
