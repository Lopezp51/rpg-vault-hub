import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Notice } from "obsidian";
import {
  buildOrganizedImagePath,
  getImageExtension,
  getMimeExtension,
  IMAGE_CATEGORIES,
  sanitizeImageBaseName,
  type ImageCategoryId,
} from "../data/imageOrganizer";
import { buildCampaignThemeVars } from "../data/themes";
import type { AnyEntityRecord, CampaignRecord } from "../data/types";
import {
  importNewVaultImage,
  listRecentVaultImages,
  listVaultImages,
  organizeVaultImage,
  type ImageLinkMode,
  type VaultImageCandidate,
} from "../services/imageOrganizerService";
import { useHub } from "./HubContext";
import {
  IconCheck,
  IconClose,
  IconDownload,
  IconFolder,
  IconImage,
  IconLink,
  IconPlus,
} from "./icons";

export interface ImageOrganizerModalProps {
  initialCampaign?: CampaignRecord;
  embedded?: boolean;
  onClose: () => void;
}

type OrganizerTab = "recent" | "upload";
type RecentFilter = "recent10" | "loose" | "all";

interface PendingUploadImage {
  data: ArrayBuffer;
  originalName: string;
  mimeType: string;
  extension: string;
  previewUrl: string;
}

export const ImageOrganizerModal: React.FC<ImageOrganizerModalProps> = ({
  initialCampaign,
  embedded = false,
  onClose,
}) => {
  const { app, index, settings, isDark, t, refresh } = useHub();

  const [listTick, setListTick] = useState<number>(0);
  const [activeTab, setActiveTab] = useState<OrganizerTab>("recent");
  const [statusBanner, setStatusBanner] = useState<string>("");

  // Live vault image lists (recomputed whenever an image is moved/added)
  const looseImages = useMemo(
    () => listVaultImages(app, false),
    [app, listTick]
  );
  const recent10Images = useMemo(
    () => listRecentVaultImages(app, 10),
    [app, listTick]
  );
  const allImages = useMemo(() => listVaultImages(app, true), [app, listTick]);

  const [recentFilter, setRecentFilter] = useState<RecentFilter>(() =>
    looseImages.length > 0 ? "loose" : "recent10"
  );

  const candidates: VaultImageCandidate[] = useMemo(() => {
    if (recentFilter === "loose") return looseImages;
    if (recentFilter === "all") return allImages;
    return recent10Images;
  }, [recentFilter, looseImages, recent10Images, allImages]);

  const [selectedPath, setSelectedPath] = useState<string>(
    () => candidates[0]?.path ?? ""
  );
  const [newName, setNewName] = useState<string>(
    () => candidates[0]?.basename ?? ""
  );
  const [campaignSlug, setCampaignSlug] = useState<string>(
    () =>
      initialCampaign?.slug ??
      settings.lastActiveCampaignSlug ??
      index.campaigns[0]?.slug ??
      ""
  );
  const [category, setCategory] = useState<ImageCategoryId>("npcs");
  const [linkAsEntity, setLinkAsEntity] = useState<boolean>(false);
  const [linkMode, setLinkMode] = useState<ImageLinkMode>("cover");
  const [targetEntityPath, setTargetEntityPath] = useState<string>("");
  const [copyEmbed, setCopyEmbed] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Upload / Paste state
  const [pendingUpload, setPendingUpload] =
    useState<PendingUploadImage | null>(null);
  const [dragOver, setDragOver] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clean up object URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (pendingUpload?.previewUrl) {
        URL.revokeObjectURL(pendingUpload.previewUrl);
      }
    };
  }, [pendingUpload]);

  // Sync selected candidate when filter or vault list changes
  useEffect(() => {
    if (activeTab !== "recent") return;
    if (candidates.length === 0) {
      setSelectedPath("");
      return;
    }
    const existing = candidates.find((c) => c.path === selectedPath);
    if (!existing) {
      setSelectedPath(candidates[0].path);
      setNewName(candidates[0].basename);
    }
  }, [activeTab, candidates, selectedPath]);

  const selectedImage = useMemo(
    () => candidates.find((c) => c.path === selectedPath) ?? candidates[0],
    [candidates, selectedPath]
  );

  const selectedCampaign = useMemo(
    () => index.campaigns.find((c) => c.slug === campaignSlug),
    [index.campaigns, campaignSlug]
  );

  const campaignEntities = useMemo<AnyEntityRecord[]>(() => {
    const all: AnyEntityRecord[] = [
      ...index.npcs,
      ...index.pcs,
      ...index.locations,
      ...index.lore,
      ...index.items,
      ...index.sessions,
      ...index.monsters,
    ];
    const filtered = campaignSlug
      ? all.filter((e) => e.campaignSlug === campaignSlug)
      : all;
    return filtered.sort((a, b) => a.title.localeCompare(b.title));
  }, [index, campaignSlug]);

  useEffect(() => {
    if (
      campaignEntities.length > 0 &&
      !campaignEntities.some((e) => e.path === targetEntityPath)
    ) {
      setTargetEntityPath(campaignEntities[0].path);
    } else if (campaignEntities.length === 0) {
      setTargetEntityPath("");
    }
  }, [campaignEntities, targetEntityPath]);

  useEffect(() => {
    if (embedded) return;
    const onKeyDown = (evt: KeyboardEvent): void => {
      if (evt.key === "Escape") {
        evt.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [embedded, onClose]);

  const loadBlobAsPendingUpload = useCallback(
    async (file: File, fromClipboard = false) => {
      const mime = file.type || "";
      const extFromName = file.name ? getImageExtension(file.name) : "";
      if (!mime.startsWith("image/") && !extFromName) {
        new Notice(t("imageOrg.invalidFile"));
        return;
      }
      const data = await file.arrayBuffer();
      const extension = extFromName || getMimeExtension(mime);
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      const base =
        file.name && !/^image\.(png|jpe?g|webp)$/i.test(file.name)
          ? sanitizeImageBaseName(file.name)
          : `imagem-${stamp}`;
      const previewUrl = URL.createObjectURL(file);

      setPendingUpload({
        data,
        originalName: file.name || `${base}.${extension}`,
        mimeType: mime || `image/${extension}`,
        extension,
        previewUrl,
      });
      setNewName(base);
      setActiveTab("upload");
      if (fromClipboard) {
        setStatusBanner(t("imageOrg.clipboardLoaded"));
      } else {
        setStatusBanner("");
      }
    },
    [t]
  );

  // Global Ctrl+V paste support while modal is open
  useEffect(() => {
    const onPaste = (evt: ClipboardEvent): void => {
      const items = evt.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item && item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            evt.preventDefault();
            void loadBlobAsPendingUpload(blob, true);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [loadBlobAsPendingUpload]);

  const campaignFolderName =
    selectedCampaign?.title || t("imageOrg.campaignGeneral");

  const previewTargetPath = useMemo(() => {
    if (activeTab === "upload") {
      if (!pendingUpload) return "";
      return buildOrganizedImagePath({
        campaignFolderName,
        category,
        baseName: newName || sanitizeImageBaseName(pendingUpload.originalName),
        extension: pendingUpload.extension,
      });
    }
    if (!selectedImage) return "";
    return buildOrganizedImagePath({
      campaignFolderName,
      category,
      baseName: newName || selectedImage.basename,
      extension: selectedImage.extension,
    });
  }, [activeTab, pendingUpload, selectedImage, campaignFolderName, category, newName]);

  const themeStyle = useMemo(
    () =>
      buildCampaignThemeVars(
        selectedCampaign?.accent,
        settings.dynamicCampaignTheme,
        isDark
      ) as React.CSSProperties,
    [selectedCampaign?.accent, settings.dynamicCampaignTheme, isDark]
  );

  const handleSelectImage = (cand: VaultImageCandidate) => {
    setSelectedPath(cand.path);
    setNewName(cand.basename);
    setStatusBanner("");
  };

  const handleFileChange = (evt: React.ChangeEvent<HTMLInputElement>) => {
    const file = evt.target.files?.[0];
    if (file) {
      void loadBlobAsPendingUpload(file, false);
    }
    evt.target.value = "";
  };

  const handleDrop = (evt: React.DragEvent<HTMLDivElement>) => {
    evt.preventDefault();
    setDragOver(false);
    const file = evt.dataTransfer.files?.[0];
    if (file) {
      void loadBlobAsPendingUpload(file, false);
    }
  };

  const handleSubmit = useCallback(
    async (evt: React.FormEvent) => {
      evt.preventDefault();
      setSubmitting(true);
      try {
        if (activeTab === "upload") {
          if (!pendingUpload) return;
          const result = await importNewVaultImage(app, {
            data: pendingUpload.data,
            originalName: pendingUpload.originalName,
            mimeType: pendingUpload.mimeType,
            campaignFolderName,
            category,
            newBaseName:
              newName.trim() || sanitizeImageBaseName(pendingUpload.originalName),
            linkToEntityPath:
              linkAsEntity && targetEntityPath ? targetEntityPath : undefined,
            linkMode,
          });
          if (copyEmbed && typeof navigator !== "undefined" && navigator.clipboard) {
            try {
              await navigator.clipboard.writeText(`![[${result.fileName}]]`);
            } catch {
              // ignore clipboard permission errors
            }
          }
          await refresh();
          setListTick((n) => n + 1);
          setPendingUpload(null);
          setNewName("");
          const msg = copyEmbed
            ? t("imageOrg.importedCopiedNotice", {
                path: result.newPath,
                file: result.fileName,
              })
            : t("imageOrg.importedNotice", { path: result.newPath });
          new Notice(msg);
          setStatusBanner(msg);
          return;
        }

        if (!selectedImage) return;
        const result = await organizeVaultImage(app, {
          file: selectedImage.file,
          campaignFolderName,
          category,
          newBaseName: newName.trim() || selectedImage.basename,
          linkToEntityPath:
            linkAsEntity && targetEntityPath ? targetEntityPath : undefined,
          linkMode,
        });
        await refresh();
        const remainingLoose = listVaultImages(app, false);
        setListTick((n) => n + 1);

        new Notice(
          result.linkedEntityPath
            ? t("imageOrg.movedAndLinkedNotice", { path: result.newPath })
            : t("imageOrg.movedNotice", { path: result.newPath })
        );

        // Stay open in queue mode if more loose images remain; otherwise switch to recent10 if loose became empty
        if (recentFilter === "loose" && remainingLoose.length > 0) {
          setSelectedPath(remainingLoose[0].path);
          setNewName(remainingLoose[0].basename);
          setStatusBanner(t("imageOrg.nextLooseHint"));
        } else {
          if (recentFilter === "loose" && remainingLoose.length === 0) {
            setRecentFilter("recent10");
          }
          setStatusBanner(t("imageOrg.movedNotice", { path: result.newPath }));
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        new Notice(t("create.errorGeneric", { message }));
      } finally {
        setSubmitting(false);
      }
    },
    [
      activeTab,
      pendingUpload,
      selectedImage,
      app,
      campaignFolderName,
      category,
      newName,
      linkAsEntity,
      targetEntityPath,
      linkMode,
      copyEmbed,
      recentFilter,
      refresh,
      t,
    ]
  );

  const canSubmit =
    !submitting &&
    (activeTab === "upload" ? Boolean(pendingUpload) : Boolean(selectedImage));

  const modalContent = (
    <div
      className={
        embedded
          ? "rvh-modal rvh-modal--image-org rvh-modal--embedded"
          : "rvh-modal rvh-modal--image-org"
      }
      style={themeStyle}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="rvh-modal-top-bar">
        <div className="rvh-modal-eyebrow">
          <IconImage size={15} />
          <span>{t("imageOrg.title")}</span>
        </div>
        <button
          type="button"
          className="rvh-icon-btn"
          onClick={onClose}
          aria-label={t("action.close")}
        >
          <IconClose size={17} />
        </button>
      </div>

      <form
        className="rvh-modal-body rvh-image-org-form"
        onSubmit={(e) => void handleSubmit(e)}
      >
        {/* Top Mode Tabs: Recent / Move vs Import / New Image */}
        <div className="rvh-image-org-top-row">
          <div className="rvh-segmented">
            <button
              type="button"
              className={
                activeTab === "recent"
                  ? "rvh-seg-btn rvh-seg-btn--active"
                  : "rvh-seg-btn"
              }
              onClick={() => {
                setActiveTab("recent");
                setStatusBanner("");
              }}
            >
              <IconImage size={13} />
              <span>{t("imageOrg.tabRecent")}</span>
            </button>
            <button
              type="button"
              className={
                activeTab === "upload"
                  ? "rvh-seg-btn rvh-seg-btn--active"
                  : "rvh-seg-btn"
              }
              onClick={() => {
                setActiveTab("upload");
                setStatusBanner("");
              }}
            >
              <IconPlus size={13} />
              <span>{t("imageOrg.tabUpload")}</span>
            </button>
          </div>

          {activeTab === "recent" && (
            <div className="rvh-segmented">
              <button
                type="button"
                className={
                  recentFilter === "recent10"
                    ? "rvh-seg-btn rvh-seg-btn--active"
                    : "rvh-seg-btn"
                }
                onClick={() => setRecentFilter("recent10")}
              >
                {t("imageOrg.filterRecent10")}
              </button>
              <button
                type="button"
                className={
                  recentFilter === "loose"
                    ? "rvh-seg-btn rvh-seg-btn--active"
                    : "rvh-seg-btn"
                }
                onClick={() => setRecentFilter("loose")}
              >
                {t("imageOrg.filterLoose", { count: looseImages.length })}
              </button>
              <button
                type="button"
                className={
                  recentFilter === "all"
                    ? "rvh-seg-btn rvh-seg-btn--active"
                    : "rvh-seg-btn"
                }
                onClick={() => setRecentFilter("all")}
              >
                {t("imageOrg.filterAll", { count: allImages.length })}
              </button>
            </div>
          )}
        </div>

        {statusBanner && (
          <div className="rvh-image-org-banner">
            <IconCheck size={14} />
            <span>{statusBanner}</span>
          </div>
        )}

        {/* TAB 1: Recent / Loose Images Visual Gallery */}
        {activeTab === "recent" && (
          <>
            {candidates.length === 0 ? (
              <div className="rvh-empty-state-box">
                <p>{t("imageOrg.noImages")}</p>
                {recentFilter === "loose" && recent10Images.length > 0 && (
                  <button
                    type="button"
                    className="rvh-btn rvh-btn--secondary rvh-btn--sm"
                    onClick={() => setRecentFilter("recent10")}
                  >
                    {t("imageOrg.filterRecent10")}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="rvh-img-recent-section">
                  <span className="rvh-img-recent-label">
                    {t("imageOrg.recentStripTitle")}
                  </span>
                  <div className="rvh-img-recent-grid">
                    {candidates.slice(0, recentFilter === "all" ? 30 : 10).map((cand) => {
                      const active = selectedImage?.path === cand.path;
                      return (
                        <article
                          key={cand.path}
                          role="button"
                          tabIndex={0}
                          className={
                            active
                              ? "rvh-img-thumb-card rvh-img-thumb-card--active"
                              : "rvh-img-thumb-card"
                          }
                          title={cand.path}
                          onClick={() => handleSelectImage(cand)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleSelectImage(cand);
                            }
                          }}
                        >
                          <div className="rvh-img-thumb-media">
                            <img src={cand.previewUrl} alt={cand.name} />
                            <span
                              className={
                                cand.isLoose
                                  ? "rvh-img-badge rvh-img-badge--loose"
                                  : "rvh-img-badge"
                              }
                            >
                              {cand.isLoose
                                ? t("imageOrg.looseBadge")
                                : t("imageOrg.organizedBadge")}
                            </span>
                          </div>
                          <span className="rvh-img-thumb-name">
                            {cand.basename}
                          </span>
                        </article>
                      );
                    })}
                  </div>
                </div>

                <div className="rvh-image-org-preview-grid">
                  <div className="rvh-image-org-preview-box">
                    {selectedImage && (
                      <img
                        src={selectedImage.previewUrl}
                        alt={selectedImage.name}
                        className="rvh-image-org-preview-img"
                      />
                    )}
                  </div>

                  <div className="rvh-image-org-fields">
                    {recentFilter === "all" && candidates.length > 30 && (
                      <label className="rvh-field">
                        <span>{t("imageOrg.selectImage")}</span>
                        <select
                          value={selectedPath}
                          onChange={(e) => {
                            const found = candidates.find(
                              (c) => c.path === e.target.value
                            );
                            if (found) handleSelectImage(found);
                          }}
                        >
                          {candidates.map((cand) => (
                            <option key={cand.path} value={cand.path}>
                              {cand.path}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label className="rvh-field">
                      <span>{t("imageOrg.newName")}</span>
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                      />
                    </label>

                    <div className="rvh-form-grid">
                      <label className="rvh-field">
                        <span>{t("imageOrg.campaign")}</span>
                        <select
                          value={campaignSlug}
                          onChange={(e) => setCampaignSlug(e.target.value)}
                        >
                          <option value="">{t("imageOrg.campaignGeneral")}</option>
                          {index.campaigns.map((c) => (
                            <option key={c.slug} value={c.slug}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="rvh-field">
                        <span>{t("imageOrg.category")}</span>
                        <select
                          value={category}
                          onChange={(e) =>
                            setCategory(e.target.value as ImageCategoryId)
                          }
                        >
                          {IMAGE_CATEGORIES.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {t(`imageOrg.category.${cat.id}`)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* TAB 2: Upload / Drag-Drop / Ctrl+V New Image */}
        {activeTab === "upload" && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="rvh-hidden-file-input"
              onChange={handleFileChange}
            />

            {!pendingUpload ? (
              <div
                className={
                  dragOver
                    ? "rvh-dropzone rvh-dropzone--dragover"
                    : "rvh-dropzone"
                }
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <IconDownload size={26} />
                <strong>{t("imageOrg.dropzoneTitle")}</strong>
                <span>{t("imageOrg.dropzoneHint")}</span>
                <button
                  type="button"
                  className="rvh-btn rvh-btn--secondary rvh-btn--sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    fileInputRef.current?.click();
                  }}
                >
                  <IconPlus size={13} />
                  <span>{t("imageOrg.pickFile")}</span>
                </button>
              </div>
            ) : (
              <div className="rvh-image-org-preview-grid">
                <div className="rvh-image-org-preview-box rvh-image-org-preview-box--upload">
                  <img
                    src={pendingUpload.previewUrl}
                    alt={pendingUpload.originalName}
                    className="rvh-image-org-preview-img"
                  />
                  <button
                    type="button"
                    className="rvh-btn rvh-btn--ghost rvh-btn--xs rvh-change-upload-btn"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {t("imageOrg.changeFile")}
                  </button>
                </div>

                <div className="rvh-image-org-fields">
                  <label className="rvh-field">
                    <span>{t("imageOrg.newName")}</span>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                    />
                  </label>

                  <div className="rvh-form-grid">
                    <label className="rvh-field">
                      <span>{t("imageOrg.campaign")}</span>
                      <select
                        value={campaignSlug}
                        onChange={(e) => setCampaignSlug(e.target.value)}
                      >
                        <option value="">{t("imageOrg.campaignGeneral")}</option>
                        {index.campaigns.map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="rvh-field">
                      <span>{t("imageOrg.category")}</span>
                      <select
                        value={category}
                        onChange={(e) =>
                          setCategory(e.target.value as ImageCategoryId)
                        }
                      >
                        {IMAGE_CATEGORIES.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {t(`imageOrg.category.${cat.id}`)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <label className="rvh-checkbox-field">
                    <input
                      type="checkbox"
                      checked={copyEmbed}
                      onChange={(e) => setCopyEmbed(e.target.checked)}
                    />
                    <span>{t("imageOrg.copyEmbed")}</span>
                  </label>
                </div>
              </div>
            )}
          </>
        )}

        {previewTargetPath && (
          <div className="rvh-image-org-dest">
            <IconFolder size={14} />
            <span className="rvh-image-org-dest-label">
              {t("imageOrg.destination")}:
            </span>
            <code>{previewTargetPath}</code>
          </div>
        )}

        {(activeTab === "upload" ? Boolean(pendingUpload) : Boolean(selectedImage)) && (
          <div className="rvh-image-org-link-box">
            <label className="rvh-checkbox-field">
              <input
                type="checkbox"
                checked={linkAsEntity}
                onChange={(e) => setLinkAsEntity(e.target.checked)}
              />
              <IconLink size={13} />
              <span>{t("imageOrg.linkCover")}</span>
            </label>

            {linkAsEntity && campaignEntities.length > 0 && (
              <div className="rvh-form-grid">
                <label className="rvh-field">
                  <span>{t("imageOrg.selectEntity")}</span>
                  <select
                    value={targetEntityPath}
                    onChange={(e) => setTargetEntityPath(e.target.value)}
                  >
                    {campaignEntities.map((ent) => (
                      <option key={ent.path} value={ent.path}>
                        [{t(`entityType.${ent.type}`)}] {ent.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="rvh-field">
                  <span>{t("imageOrg.linkModeLabel")}</span>
                  <select
                    value={linkMode}
                    onChange={(e) =>
                      setLinkMode(e.target.value as ImageLinkMode)
                    }
                  >
                    <option value="cover">{t("imageOrg.linkModeCover")}</option>
                    <option value="gallery">
                      {t("imageOrg.linkModeGallery")}
                    </option>
                  </select>
                </label>
              </div>
            )}
          </div>
        )}

        <div className="rvh-modal-footer">
          <button
            type="button"
            className="rvh-btn rvh-btn--ghost"
            onClick={onClose}
            disabled={submitting}
          >
            {t("action.close")}
          </button>
          <button
            type="submit"
            className="rvh-btn rvh-btn--primary"
            disabled={!canSubmit}
          >
            <IconImage size={14} />
            <span>
              {activeTab === "upload"
                ? submitting
                  ? t("imageOrg.importing")
                  : t("imageOrg.importSubmit")
                : submitting
                ? t("imageOrg.moving")
                : t("imageOrg.submit")}
            </span>
          </button>
        </div>
      </form>
    </div>
  );

  if (embedded) {
    return modalContent;
  }

  return (
    <div
      className="rvh-modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      {modalContent}
    </div>
  );
};
