import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Notice } from "obsidian";
import { formatSessionFileName } from "../data/schema";
import {
  buildCampaignThemeVars,
  CAMPAIGN_ACCENT_SWATCHES,
} from "../data/themes";
import type {
  CampaignRecord,
  CampaignRole,
  EntityType,
  LocationType,
  NpcStatus,
} from "../data/types";
import { createEntityNote } from "../services/frontmatterWriter";
import { useHub } from "./HubContext";
import { EntityTypeIcon, IconClose, IconPlus } from "./icons";

interface CreateEntityModalProps {
  campaign?: CampaignRecord;
  initialType?: EntityType;
  embedded?: boolean;
  onClose: () => void;
  onCreated?: (filePath: string, type: EntityType) => void;
}

const CREATABLE_TYPES: EntityType[] = [
  "session",
  "npc",
  "location",
  "lore",
  "item",
  "pc",
  "monster",
  "campaign",
];

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const CreateEntityModal: React.FC<CreateEntityModalProps> = ({
  campaign,
  initialType,
  embedded = false,
  onClose,
  onCreated,
}) => {
  const { app, index, settings, isDark, t, refresh, openNote } = useHub();

  const [entityType, setEntityType] = useState<EntityType>(
    initialType ?? (campaign ? "session" : "campaign")
  );
  const [title, setTitle] = useState("");
  const [system, setSystem] = useState(campaign?.system || "D&D 5e");
  const [campaignRole, setCampaignRole] = useState<CampaignRole>("player");
  const [setting, setSetting] = useState("");
  const [accent, setAccent] = useState(CAMPAIGN_ACCENT_SWATCHES[0].hex);
  const [status, setStatus] = useState<NpcStatus>("alive");
  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [factions, setFactions] = useState("");
  const [locationType, setLocationType] = useState<LocationType>("building");
  const [parent, setParent] = useState("");
  const [category, setCategory] = useState("");
  const [holder, setHolder] = useState("");
  const [rarity, setRarity] = useState("");
  const [player, setPlayer] = useState("");
  const [className, setClassName] = useState("");
  const [level, setLevel] = useState("1");
  const [isMine, setIsMine] = useState(false);
  const [cr, setCr] = useState("");
  const [creatureType, setCreatureType] = useState("");
  const [date, setDate] = useState(todayIso);
  const [act, setAct] = useState("");
  const [gmOnly, setGmOnly] = useState(false);
  const [openAfterCreate, setOpenAfterCreate] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const nextSessionNumber = useMemo(() => {
    if (!campaign) return 1;
    const nums = index.sessions
      .filter((s) => s.campaignSlug === campaign.slug)
      .map((s) => s.number);
    return nums.length > 0 ? Math.max(...nums) + 1 : 1;
  }, [campaign, index.sessions]);

  const suggestedSessionFile = useMemo(
    () =>
      formatSessionFileName(
        nextSessionNumber,
        campaign?.role === "gm"
          ? t("create.sessionPrefix.gm")
          : t("create.sessionPrefix.player")
      ),
    [nextSessionNumber, campaign?.role, t]
  );

  const campaignLocations = useMemo(
    () =>
      index.locations
        .filter((l) => !campaign || l.campaignSlug === campaign.slug)
        .map((l) => l.title),
    [index.locations, campaign]
  );

  const campaignFactions = useMemo(
    () =>
      index.lore
        .filter((l) => !campaign || l.campaignSlug === campaign.slug)
        .map((l) => l.title),
    [index.lore, campaign]
  );

  const campaignHolders = useMemo(() => {
    const set = new Set<string>();
    for (const p of index.pcs) {
      if (!campaign || p.campaignSlug === campaign.slug) set.add(p.title);
    }
    for (const n of index.npcs) {
      if (!campaign || n.campaignSlug === campaign.slug) set.add(n.title);
    }
    for (const l of index.locations) {
      if (!campaign || l.campaignSlug === campaign.slug) set.add(l.title);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [index.pcs, index.npcs, index.locations, campaign]);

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

  const modalThemeStyle = useMemo(
    () =>
      buildCampaignThemeVars(
        campaign?.accent,
        settings.dynamicCampaignTheme,
        isDark
      ) as React.CSSProperties,
    [campaign?.accent, settings.dynamicCampaignTheme, isDark]
  );

  const handleSubmit = useCallback(
    async (evt: React.FormEvent) => {
      evt.preventDefault();
      const trimmedTitle =
        title.trim() ||
        (entityType === "session" ? suggestedSessionFile : "");
      if (!trimmedTitle) {
        new Notice(t("create.errorNameRequired"));
        return;
      }

      setSubmitting(true);
      try {
        const parseCsv = (s: string): string[] =>
          s
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean);

        const file = await createEntityNote(app, {
          settings,
          campaign: entityType === "campaign" ? undefined : campaign,
          customFileName:
            entityType === "session" ? suggestedSessionFile : undefined,
          input: {
            type: entityType,
            title: trimmedTitle,
            campaign: campaign?.title,
            system: entityType === "campaign" || entityType === "monster" ? system : undefined,
            campaignRole: entityType === "campaign" ? campaignRole : undefined,
            setting: entityType === "campaign" ? setting : undefined,
            accent: entityType === "campaign" ? accent : undefined,
            started: entityType === "campaign" ? date : undefined,
            number: entityType === "session" ? nextSessionNumber : undefined,
            act: entityType === "session" ? act : undefined,
            date: entityType === "session" ? date : undefined,
            status: entityType === "npc" || entityType === "pc" ? status : undefined,
            role: entityType === "npc" ? role : undefined,
            location: entityType === "npc" ? location : undefined,
            factions:
              entityType === "npc" || entityType === "pc"
                ? parseCsv(factions)
                : undefined,
            locationType: entityType === "location" ? locationType : undefined,
            parent: entityType === "location" ? parent : undefined,
            category:
              entityType === "lore" || entityType === "item" ? category : undefined,
            holder: entityType === "item" ? holder : undefined,
            rarity: entityType === "item" ? rarity : undefined,
            player: entityType === "pc" ? player : undefined,
            className: entityType === "pc" ? className : undefined,
            level: entityType === "pc" && level ? Number(level) : undefined,
            isMine: entityType === "pc" ? isMine : undefined,
            cr: entityType === "monster" ? cr : undefined,
            creatureType: entityType === "monster" ? creatureType : undefined,
            campaigns:
              entityType === "monster" && campaign ? [campaign.title] : undefined,
            gmOnly,
          },
        });

        await refresh();
        new Notice(t("create.createdNotice", { path: file.path }));
        onCreated?.(file.path, entityType);
        if (openAfterCreate) {
          await openNote(file.path);
        }
        onClose();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        new Notice(t("create.errorGeneric", { message }));
      } finally {
        setSubmitting(false);
      }
    },
    [
      title,
      entityType,
      suggestedSessionFile,
      t,
      app,
      settings,
      campaign,
      system,
      campaignRole,
      setting,
      accent,
      date,
      nextSessionNumber,
      act,
      status,
      role,
      location,
      factions,
      locationType,
      parent,
      category,
      holder,
      rarity,
      player,
      className,
      level,
      isMine,
      cr,
      creatureType,
      gmOnly,
      refresh,
      onCreated,
      openAfterCreate,
      openNote,
      onClose,
    ]
  );

  const availableTypes = campaign
    ? CREATABLE_TYPES
    : (["campaign", "monster"] as EntityType[]);

  const modalContent = (
      <div
        className={
          embedded
            ? "rvh-modal rvh-modal--create rvh-modal--embedded"
            : "rvh-modal rvh-modal--create"
        }
        style={modalThemeStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rvh-modal-top-bar">
          <div className="rvh-modal-eyebrow">
            <IconPlus size={15} />
            <span>{t("create.title")}</span>
            {campaign && entityType !== "campaign" && (
              <>
                <span className="rvh-dot">·</span>
                <span>{campaign.title}</span>
              </>
            )}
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

        <form className="rvh-modal-body rvh-create-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="rvh-type-picker">
            {availableTypes.map((typeOption) => (
              <button
                key={typeOption}
                type="button"
                className={
                  entityType === typeOption
                    ? "rvh-type-chip rvh-type-chip--active"
                    : "rvh-type-chip"
                }
                onClick={() => setEntityType(typeOption)}
              >
                <EntityTypeIcon type={typeOption} size={14} />
                <span>{t(`entityType.${typeOption}`)}</span>
              </button>
            ))}
          </div>

          {entityType === "session" && (
            <div className="rvh-info-banner">
              {t("create.sessionAutoHint", { fileName: `${suggestedSessionFile}.md` })}
            </div>
          )}

          <label className="rvh-field">
            <span>{t("modal.field.title")}</span>
            <input
              type="text"
              autoFocus
              value={title}
              placeholder={
                entityType === "session"
                  ? `${suggestedSessionFile} — ${t("create.sessionTitlePlaceholder")}`
                  : t(`entityType.${entityType}`)
              }
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>

          {entityType === "campaign" && (
            <>
              <div className="rvh-form-grid">
                <label className="rvh-field">
                  <span>{t("modal.field.system")}</span>
                  <input
                    type="text"
                    value={system}
                    onChange={(e) => setSystem(e.target.value)}
                  />
                </label>
                <label className="rvh-field">
                  <span>{t("modal.field.campaignRole")}</span>
                  <select
                    value={campaignRole}
                    onChange={(e) =>
                      setCampaignRole(e.target.value as CampaignRole)
                    }
                  >
                    <option value="player">{t("role.player")}</option>
                    <option value="gm">{t("role.gm")}</option>
                  </select>
                </label>
                <label className="rvh-field">
                  <span>{t("modal.field.setting")}</span>
                  <input
                    type="text"
                    value={setting}
                    onChange={(e) => setSetting(e.target.value)}
                  />
                </label>
                <label className="rvh-field">
                  <span>{t("modal.field.date")}</span>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              </div>
              <div className="rvh-field">
                <span>{t("modal.field.accent")}</span>
                <div className="rvh-swatch-row">
                  {CAMPAIGN_ACCENT_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.hex}
                      type="button"
                      className={
                        accent === swatch.hex
                          ? "rvh-swatch rvh-swatch--active"
                          : "rvh-swatch"
                      }
                      style={{ backgroundColor: swatch.hex }}
                      title={swatch.name}
                      onClick={() => setAccent(swatch.hex)}
                    />
                  ))}
                  <input
                    type="text"
                    className="rvh-swatch-input"
                    value={accent}
                    onChange={(e) => setAccent(e.target.value)}
                  />
                </div>
              </div>
            </>
          )}

          {entityType === "session" && (
            <div className="rvh-form-grid">
              <label className="rvh-field">
                <span>{t("modal.field.date")}</span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.act")}</span>
                <input
                  type="text"
                  value={act}
                  placeholder={t("create.actPlaceholder")}
                  onChange={(e) => setAct(e.target.value)}
                />
              </label>
            </div>
          )}

          {entityType === "npc" && (
            <div className="rvh-form-grid">
              <label className="rvh-field">
                <span>{t("modal.field.status")}</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as NpcStatus)}
                >
                  <option value="alive">{t("npcStatus.alive")}</option>
                  <option value="dead">{t("npcStatus.dead")}</option>
                  <option value="missing">{t("npcStatus.missing")}</option>
                  <option value="deity">{t("npcStatus.deity")}</option>
                  <option value="unknown">{t("npcStatus.unknown")}</option>
                </select>
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.role")}</span>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                />
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.location")}</span>
                <input
                  type="text"
                  list="rvh-create-locations"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.factions")}</span>
                <input
                  type="text"
                  list="rvh-create-factions"
                  value={factions}
                  placeholder={t("modal.field.factionsHint")}
                  onChange={(e) => setFactions(e.target.value)}
                />
              </label>
            </div>
          )}

          {entityType === "location" && (
            <div className="rvh-form-grid">
              <label className="rvh-field">
                <span>{t("modal.field.locationType")}</span>
                <select
                  value={locationType}
                  onChange={(e) => setLocationType(e.target.value as LocationType)}
                >
                  <option value="region">{t("locationType.region")}</option>
                  <option value="city">{t("locationType.city")}</option>
                  <option value="building">{t("locationType.building")}</option>
                  <option value="dungeon">{t("locationType.dungeon")}</option>
                  <option value="landmark">{t("locationType.landmark")}</option>
                </select>
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.parent")}</span>
                <input
                  type="text"
                  list="rvh-create-locations"
                  value={parent}
                  onChange={(e) => setParent(e.target.value)}
                />
              </label>
            </div>
          )}

          {entityType === "lore" && (
            <label className="rvh-field">
              <span>{t("modal.field.category")}</span>
              <input
                type="text"
                value={category}
                placeholder={t("create.loreCategoryPlaceholder")}
                onChange={(e) => setCategory(e.target.value)}
              />
            </label>
          )}

          {entityType === "item" && (
            <div className="rvh-form-grid">
              <label className="rvh-field">
                <span>{t("modal.field.holder")}</span>
                <input
                  type="text"
                  list="rvh-create-holders"
                  value={holder}
                  onChange={(e) => setHolder(e.target.value)}
                />
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.rarity")}</span>
                <input
                  type="text"
                  value={rarity}
                  onChange={(e) => setRarity(e.target.value)}
                />
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.category")}</span>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </label>
            </div>
          )}

          {entityType === "pc" && (
            <div className="rvh-form-grid">
              <label className="rvh-field">
                <span>{t("modal.field.player")}</span>
                <input
                  type="text"
                  value={player}
                  onChange={(e) => setPlayer(e.target.value)}
                />
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.class")}</span>
                <input
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                />
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.level")}</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                />
              </label>
              <label className="rvh-checkbox-field">
                <input
                  type="checkbox"
                  checked={isMine}
                  onChange={(e) => setIsMine(e.target.checked)}
                />
                <span>{t("modal.field.isMine")}</span>
              </label>
            </div>
          )}

          {entityType === "monster" && (
            <div className="rvh-form-grid">
              <label className="rvh-field">
                <span>{t("modal.field.system")}</span>
                <input
                  type="text"
                  value={system}
                  onChange={(e) => setSystem(e.target.value)}
                />
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.creatureType")}</span>
                <input
                  type="text"
                  value={creatureType}
                  onChange={(e) => setCreatureType(e.target.value)}
                />
              </label>
              <label className="rvh-field">
                <span>{t("modal.field.cr")}</span>
                <input
                  type="text"
                  value={cr}
                  onChange={(e) => setCr(e.target.value)}
                />
              </label>
            </div>
          )}

          <div className="rvh-create-toggles">
            {entityType !== "campaign" && (
              <label className="rvh-checkbox-field">
                <input
                  type="checkbox"
                  checked={gmOnly}
                  onChange={(e) => setGmOnly(e.target.checked)}
                />
                <span>{t("modal.field.gmOnly")}</span>
              </label>
            )}
            <label className="rvh-checkbox-field">
              <input
                type="checkbox"
                checked={openAfterCreate}
                onChange={(e) => setOpenAfterCreate(e.target.checked)}
              />
              <span>{t("create.openAfterCreate")}</span>
            </label>
          </div>

          <datalist id="rvh-create-locations">
            {campaignLocations.map((loc) => (
              <option key={loc} value={loc} />
            ))}
          </datalist>
          <datalist id="rvh-create-factions">
            {campaignFactions.map((fac) => (
              <option key={fac} value={fac} />
            ))}
          </datalist>
          <datalist id="rvh-create-holders">
            {campaignHolders.map((h) => (
              <option key={h} value={h} />
            ))}
          </datalist>

          <div className="rvh-modal-footer">
            <button
              type="button"
              className="rvh-btn rvh-btn--ghost"
              onClick={onClose}
              disabled={submitting}
            >
              {t("action.cancel")}
            </button>
            <button
              type="submit"
              className="rvh-btn rvh-btn--primary"
              disabled={submitting}
            >
              <IconPlus size={14} />
              <span>{t("action.create")}</span>
            </button>
          </div>
        </form>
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
