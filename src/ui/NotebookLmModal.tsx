import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Notice } from "obsidian";
import {
  compileNotebookLmBundle,
  computeBundleDiff,
  type NotebookLmSessionLayersOption,
  type NotebookLmSyncState,
} from "../data/notebooklm";
import { buildCampaignThemeVars } from "../data/themes";
import type {
  CampaignRecord,
  NotebookLmFormat,
  NotebookLmProfile,
} from "../data/types";
import {
  getExportBaseFolder,
  getExportUpdateFolder,
  markNotebookLmSynced,
  openFolderInSystemExplorer,
  readNotebookLmSyncState,
  writeNotebookLmExport,
} from "../services/exportWriter";
import { useHub } from "./HubContext";
import {
  IconCheck,
  IconClose,
  IconDownload,
  IconFolder,
  IconRefresh,
  IconSparkles,
} from "./icons";

interface NotebookLmModalProps {
  initialCampaign?: CampaignRecord;
  embedded?: boolean;
  onClose: () => void;
}

export const NotebookLmModal: React.FC<NotebookLmModalProps> = ({
  initialCampaign,
  embedded = false,
  onClose,
}) => {
  const { app, index, settings, isDark, t } = useHub();

  const defaultCampaign = initialCampaign ?? index.campaigns[0];
  const [selectedSlug, setSelectedSlug] = useState<string>(
    defaultCampaign?.slug ?? ""
  );
  const [profile, setProfile] = useState<NotebookLmProfile>(
    defaultCampaign?.role ?? "player"
  );
  const [format, setFormat] = useState<NotebookLmFormat>(
    settings.notebookLmFormat
  );
  const [batchSize, setBatchSize] = useState<number>(
    settings.notebookLmSessionBatchSize
  );
  const [sessionLayers, setSessionLayers] =
    useState<NotebookLmSessionLayersOption>("summaryAndFull");

  const [syncState, setSyncState] = useState<NotebookLmSyncState | null>(null);
  const [busy, setBusy] = useState(false);
  const [lastWriteMsg, setLastWriteMsg] = useState<string | null>(null);

  const selectedCampaign = useMemo(
    () => index.campaigns.find((c) => c.slug === selectedSlug),
    [index.campaigns, selectedSlug]
  );

  // Escape key closes modal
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

  // Load previous _sync_state.json whenever campaign or profile changes
  useEffect(() => {
    if (!selectedSlug) {
      setSyncState(null);
      return;
    }
    let cancelled = false;
    setLastWriteMsg(null);
    void readNotebookLmSyncState(app, settings, selectedSlug, profile).then(
      (state) => {
        if (!cancelled) setSyncState(state);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [app, settings, selectedSlug, profile]);

  const generatedFiles = useMemo(() => {
    if (!selectedSlug) return [];
    return compileNotebookLmBundle(index, selectedSlug, {
      profile,
      format,
      sessionBatchSize: batchSize,
      sessionLayers,
    });
  }, [index, selectedSlug, profile, format, batchSize, sessionLayers]);

  const diff = useMemo(
    () => computeBundleDiff(generatedFiles, syncState),
    [generatedFiles, syncState]
  );

  const outputPath = selectedSlug
    ? getExportBaseFolder(settings, selectedSlug, profile)
    : "";
  const updateFolderPath = selectedSlug
    ? getExportUpdateFolder(settings, selectedSlug, profile)
    : "";

  const modalThemeStyle = useMemo(
    () =>
      buildCampaignThemeVars(
        selectedCampaign?.accent,
        settings.dynamicCampaignTheme,
        isDark
      ) as React.CSSProperties,
    [selectedCampaign?.accent, settings.dynamicCampaignTheme, isDark]
  );

  const handleGenerate = useCallback(async () => {
    if (!selectedSlug) return;
    setBusy(true);
    try {
      const summary = await writeNotebookLmExport(
        app,
        settings,
        selectedSlug,
        profile,
        diff
      );
      const msg = t("notebooklm.generatedNotice", {
        written: summary.writtenCount,
        updates: summary.updateCount,
      });
      setLastWriteMsg(msg);
      new Notice(msg);
    } finally {
      setBusy(false);
    }
  }, [app, settings, selectedSlug, profile, diff, t]);

  const handleMarkSynced = useCallback(async () => {
    if (!selectedSlug) return;
    setBusy(true);
    try {
      const next = await markNotebookLmSynced(
        app,
        settings,
        selectedSlug,
        profile,
        generatedFiles
      );
      setSyncState(next);
      new Notice(t("notebooklm.markedSyncedNotice"));
    } finally {
      setBusy(false);
    }
  }, [app, settings, selectedSlug, profile, generatedFiles, t]);

  const handleOpenExplorer = useCallback(() => {
    if (!updateFolderPath) return;
    const opened = openFolderInSystemExplorer(app, updateFolderPath);
    if (!opened) {
      new Notice(t("notebooklm.explorerUnavailable", { path: updateFolderPath }));
    }
  }, [app, updateFolderPath, t]);

  const pendingCount = diff.newCount + diff.modifiedCount;

  const statusBadge = (
    status: "new" | "modified" | "unchanged" | "removed"
  ): { icon: React.ReactNode; label: string; className: string } => {
    switch (status) {
      case "new":
        return {
          icon: <IconSparkles size={11} />,
          label: t("notebooklm.status.new"),
          className: "rvh-nlm-badge rvh-nlm-badge--new",
        };
      case "modified":
        return {
          icon: <IconRefresh size={11} />,
          label: t("notebooklm.status.modified"),
          className: "rvh-nlm-badge rvh-nlm-badge--modified",
        };
      case "unchanged":
        return {
          icon: <IconCheck size={11} />,
          label: t("notebooklm.status.unchanged"),
          className: "rvh-nlm-badge rvh-nlm-badge--unchanged",
        };
      case "removed":
        return {
          icon: <IconClose size={11} />,
          label: t("notebooklm.status.removed"),
          className: "rvh-nlm-badge rvh-nlm-badge--removed",
        };
    }
  };

  const modalContent = (
      <div
        className={
          embedded
            ? "rvh-modal rvh-modal--nlm rvh-modal--embedded"
            : "rvh-modal rvh-modal--nlm"
        }
        style={modalThemeStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rvh-modal-top-bar">
          <div className="rvh-modal-eyebrow">
            <IconDownload size={15} />
            <span>{t("notebooklm.title")}</span>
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

        <div className="rvh-modal-body rvh-nlm-body">
          <p className="rvh-muted-copy">{t("notebooklm.subtitle")}</p>

          {index.campaigns.length === 0 ? (
            <div className="rvh-empty-state-box">
              {t("notebooklm.noCampaigns")}
            </div>
          ) : (
            <>
              {/* Configuration Controls */}
              <div className="rvh-nlm-controls">
                <label className="rvh-field">
                  <span>{t("notebooklm.campaign")}</span>
                  <select
                    className="rvh-select"
                    value={selectedSlug}
                    onChange={(e) => {
                      const nextSlug = e.target.value;
                      setSelectedSlug(nextSlug);
                      const camp = index.campaigns.find(
                        (c) => c.slug === nextSlug
                      );
                      if (camp) setProfile(camp.role);
                    }}
                  >
                    {index.campaigns.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.title} ({t(`role.${c.role}`)})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="rvh-field">
                  <span>{t("notebooklm.profile")}</span>
                  <select
                    className="rvh-select"
                    value={profile}
                    onChange={(e) =>
                      setProfile(e.target.value as NotebookLmProfile)
                    }
                  >
                    <option value="player">
                      {t("notebooklm.profile.player")}
                    </option>
                    <option value="gm">{t("notebooklm.profile.gm")}</option>
                  </select>
                </label>

                <label className="rvh-field">
                  <span>{t("notebooklm.format")}</span>
                  <select
                    className="rvh-select"
                    value={format}
                    onChange={(e) =>
                      setFormat(e.target.value as NotebookLmFormat)
                    }
                  >
                    <option value="md">{t("format.markdown")}</option>
                    <option value="txt">{t("format.plainText")}</option>
                  </select>
                </label>

                <label className="rvh-field">
                  <span>{t("notebooklm.batchSize")}</span>
                  <select
                    className="rvh-select"
                    value={batchSize}
                    onChange={(e) => setBatchSize(Number(e.target.value))}
                  >
                    {[5, 10, 15, 20].map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="rvh-field rvh-nlm-field-wide">
                  <span>{t("notebooklm.layers")}</span>
                  <select
                    className="rvh-select"
                    value={sessionLayers}
                    onChange={(e) =>
                      setSessionLayers(
                        e.target.value as NotebookLmSessionLayersOption
                      )
                    }
                  >
                    <option value="summaryAndFull">
                      {t("notebooklm.layers.summaryAndFull")}
                    </option>
                    <option value="summaryOnly">
                      {t("notebooklm.layers.summaryOnly")}
                    </option>
                    <option value="all">{t("notebooklm.layers.all")}</option>
                  </select>
                </label>
              </div>

              {/* Summary Strip */}
              <div className="rvh-nlm-summary-bar">
                <div className="rvh-nlm-summary-main">
                  <strong>
                    {t("notebooklm.totalSummary", {
                      files: generatedFiles.length,
                      words: diff.totalWords.toLocaleString(),
                      pending: pendingCount,
                    })}
                  </strong>
                  <span className="rvh-nlm-sync-meta">
                    {syncState
                      ? t("notebooklm.lastSync", {
                          date: new Date(syncState.syncedAt).toLocaleString(),
                        })
                      : t("notebooklm.neverSynced")}
                  </span>
                </div>
                <div className="rvh-nlm-path-chip">
                  {t("notebooklm.outputPath", { path: outputPath })}
                </div>
              </div>

              {lastWriteMsg && (
                <div className="rvh-nlm-feedback">
                  <IconCheck size={14} />
                  <span>{lastWriteMsg}</span>
                </div>
              )}

              {/* Diff Table */}
              <div className="rvh-nlm-table-wrap">
                <table className="rvh-nlm-table">
                  <thead>
                    <tr>
                      <th>{t("notebooklm.colFile")}</th>
                      <th>{t("notebooklm.colStatus")}</th>
                      <th className="rvh-nlm-col-num">
                        {t("notebooklm.colWords")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.items.map((item) => {
                      const badge = statusBadge(item.status);
                      return (
                        <tr key={item.fileName}>
                          <td className="rvh-nlm-filename">{item.fileName}</td>
                          <td>
                            <span className={badge.className}>
                              {badge.icon}
                              <span>{badge.label}</span>
                            </span>
                          </td>
                          <td className="rvh-nlm-col-num">
                            {item.status === "removed"
                              ? "—"
                              : t("notebooklm.words", {
                                  count: item.wordCount.toLocaleString(),
                                })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Action Footer */}
              <div className="rvh-nlm-footer">
                <button
                  type="button"
                  className="rvh-btn rvh-btn--primary"
                  disabled={busy || generatedFiles.length === 0}
                  onClick={() => void handleGenerate()}
                >
                  <IconDownload size={14} />
                  <span>
                    {busy
                      ? t("notebooklm.generating")
                      : t("notebooklm.generate")}
                  </span>
                </button>

                <button
                  type="button"
                  className="rvh-btn rvh-btn--secondary"
                  disabled={busy}
                  onClick={handleOpenExplorer}
                >
                  <IconFolder size={14} />
                  <span>{t("notebooklm.openUpdateFolder")}</span>
                </button>

                <button
                  type="button"
                  className="rvh-btn rvh-btn--ghost"
                  disabled={busy || generatedFiles.length === 0}
                  onClick={() => void handleMarkSynced()}
                >
                  <IconCheck size={14} />
                  <span>{t("notebooklm.markSynced")}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
  );

  if (embedded) return modalContent;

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
