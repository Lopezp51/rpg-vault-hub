import React, { useMemo, useRef, useState } from "react";
import {
  COVER_COLOR_PRESETS,
  GRIMOIRE_CLASP_STYLES,
  GRIMOIRE_CORNER_STYLES,
  GRIMOIRE_EMBLEMS,
  GRIMOIRE_PAPER_STYLES,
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
  IconCheck,
  IconClose,
  IconExternalLink,
  IconFolder,
  IconImage,
  IconPalette,
  IconSearch,
  IconSparkles,
  IconTrash,
} from "./icons";

export { GrimoireEmblemIcon };

const COVER_GUIDE_PATH =
  "assets/_templates/Guia - Capas de Grimório (Nano Banana).md";
const COVER_TEMPLATE_PATH = "assets/_templates/molde-capa-grimorio.png";

interface BookCoverCustomizerProps {
  config: GrimoireConfig;
  ownerKind: "character" | "campaign";
  ownerSlug: string;
  sourcePath: string;
  saving: boolean;
  savedJustNow: boolean;
  onChange: (next: GrimoireConfig) => void;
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

export const BookCoverCustomizer: React.FC<BookCoverCustomizerProps> = ({
  config,
  ownerKind,
  ownerSlug,
  sourcePath,
  saving,
  savedJustNow,
  onChange,
  onClose,
}) => {
  const { app, t, resolveImageSrc, openNote } = useHub();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);
  const [vaultPickerOpen, setVaultPickerOpen] = useState(false);
  const [vaultQuery, setVaultQuery] = useState("");
  const [vaultRefreshTick, setVaultRefreshTick] = useState(0);

  const patch = (partial: Partial<GrimoireConfig>): void => {
    onChange({ ...config, ...partial });
  };

  const hasCoverImage = Boolean(config.coverImage);
  const activeCoverUrl = useMemo(
    () => resolveImageSrc(config.coverImage, sourcePath),
    [resolveImageSrc, config.coverImage, sourcePath]
  );

  const hasGuideNote = useMemo(
    () => Boolean(app.vault.getAbstractFileByPath(COVER_GUIDE_PATH)),
    [app]
  );

  const templateHintText = t("grimoire.customizer.templateHint");
  const templateHintParts = templateHintText.split(COVER_TEMPLATE_PATH);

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
    onChange({
      ...config,
      coverImage: imagePath,
      coverImageShowText: config.coverImageShowText ?? true,
      coverImageShowSpine: config.coverImageShowSpine ?? true,
      coverImageShowFittings: config.coverImageShowFittings ?? false,
    });
  };

  const handleClearCoverImage = (): void => {
    const next: GrimoireConfig = {
      coverColor: config.coverColor,
      cornerStyle: config.cornerStyle,
      claspStyle: config.claspStyle,
      emblem: config.emblem,
      paperStyle: config.paperStyle,
    };
    onChange(next);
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
            <p className="rvh-cover-studio-subtitle">
              {t("grimoire.customizer.description")}
            </p>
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

      <div className="rvh-cover-studio-body">
        {/* 0. Custom Cover Art (Nano Banana / Vault Image) */}
        <section className="rvh-studio-section rvh-studio-cover-art-section">
          <div className="rvh-studio-label">
            {t("grimoire.customizer.coverArt")}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="rvh-hidden-file-input"
            onChange={(e) => void handleFileChange(e)}
          />

          {hasCoverImage && (
            <div className="rvh-studio-cover-preview-card">
              <div className="rvh-studio-cover-thumb">
                {activeCoverUrl ? (
                  <img src={activeCoverUrl} alt="" />
                ) : (
                  <IconImage size={18} />
                )}
              </div>
              <div className="rvh-studio-cover-meta">
                <span className="rvh-studio-cover-path" title={config.coverImage}>
                  {config.coverImage}
                </span>
                <button
                  type="button"
                  className="rvh-studio-clear-cover-btn"
                  onClick={handleClearCoverImage}
                >
                  <IconTrash size={11} />
                  <span>{t("grimoire.customizer.useDefaultLeather")}</span>
                </button>
              </div>
            </div>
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
                  placeholder={t("grimoire.customizer.vaultSearchPlaceholder")}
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

          {hasCoverImage && (
            <div className="rvh-studio-toggles">
              <label className="rvh-studio-toggle-row">
                <input
                  type="checkbox"
                  checked={config.coverImageShowText !== false}
                  onChange={(e) =>
                    patch({ coverImageShowText: e.target.checked })
                  }
                />
                <span>{t("grimoire.customizer.showText")}</span>
              </label>

              <label className="rvh-studio-toggle-row">
                <input
                  type="checkbox"
                  checked={config.coverImageShowSpine !== false}
                  onChange={(e) =>
                    patch({ coverImageShowSpine: e.target.checked })
                  }
                />
                <span>{t("grimoire.customizer.showSpine")}</span>
              </label>

              <label className="rvh-studio-toggle-row">
                <input
                  type="checkbox"
                  checked={config.coverImageShowFittings === true}
                  onChange={(e) =>
                    patch({ coverImageShowFittings: e.target.checked })
                  }
                />
                <span>{t("grimoire.customizer.showFittings")}</span>
              </label>
            </div>
          )}

          <div className="rvh-studio-template-hint">
            <div className="rvh-studio-template-hint-text">
              <IconSparkles size={12} />
              <span>
                {templateHintParts.length === 2 ? (
                  <>
                    {templateHintParts[0]}
                    <code className="rvh-studio-code-pill">
                      {COVER_TEMPLATE_PATH}
                    </code>
                    {templateHintParts[1]}
                  </>
                ) : (
                  templateHintText
                )}
              </span>
            </div>
            {hasGuideNote && (
              <button
                type="button"
                className="rvh-studio-guide-btn"
                onClick={() => void openNote(COVER_GUIDE_PATH)}
              >
                <IconExternalLink size={11} />
                <span>{t("grimoire.customizer.openGuide")}</span>
              </button>
            )}
          </div>
        </section>

        {/* 1. Leather Cover Color */}
        <section className="rvh-studio-section">
          <div className="rvh-studio-label">
            {t("grimoire.customizer.leatherColor")}
          </div>
          {hasCoverImage && (
            <p className="rvh-studio-helper-note">
              {t("grimoire.customizer.leatherHintCustomCover")}
            </p>
          )}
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

        {/* 4. Center Emblem */}
        <section className="rvh-studio-section">
          <div className="rvh-studio-label">
            {t("grimoire.customizer.emblem")}
          </div>
          <div className="rvh-studio-emblem-grid">
            {GRIMOIRE_EMBLEMS.map((emblem: GrimoireEmblem) => {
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
                  <GrimoireEmblemIcon emblem={emblem} size={16} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 5. Paper Style */}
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
        <span className="rvh-studio-save-status">
          {saving ? (
            t("grimoire.customizer.saving")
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
      </div>
    </aside>
  );
};
