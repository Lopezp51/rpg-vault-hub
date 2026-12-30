import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Notice, Platform, type App } from "obsidian";
import {
  addTracker,
  adjustTracker,
  applyDamage,
  applyHeal,
  applyLongRest,
  applyShortRest,
  applyTempHp,
  normalizeCombatState,
  removeTracker,
  toggleDeathSave,
  toggleHitDie,
  type CharacterCombatState,
  type ResourceResetMode,
  type ResourceTracker,
} from "../data/characterTrackers";
import type { Dnd5eAbilityKey, PcRecord } from "../data/types";
import type { TranslationKey } from "../i18n/index";
import { updateEntityFrontmatter } from "../services/frontmatterWriter";
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconFlame,
  IconHeartPulse,
  IconMinus,
  IconMoon,
  IconPlus,
  IconShield,
  IconSparkles,
  IconSun,
  IconSword,
  IconTrash,
  IconZap,
} from "./icons";

export interface NativeCharacterSheetProps {
  app: App;
  pc: PcRecord;
  campaignTitle?: string;
  portraitSrc?: string;
  pluginAvailableOnDesktop: boolean;
  hideDesktopBanner?: boolean;
  onSwitchToEmbedded?: () => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const ABILITY_ORDER: readonly Dnd5eAbilityKey[] = [
  "str",
  "dex",
  "con",
  "int",
  "wis",
  "cha",
];

function formatMod(mod: number): string {
  return mod >= 0 ? `+${mod}` : String(mod);
}

export const NativeCharacterSheet: React.FC<NativeCharacterSheetProps> = ({
  app,
  pc,
  campaignTitle,
  portraitSrc,
  pluginAvailableOnDesktop,
  hideDesktopBanner = false,
  onSwitchToEmbedded,
  t,
}) => {
  const summary = pc.sheetSummary;

  const [combat, setCombat] = useState<CharacterCombatState>(() =>
    normalizeCombatState(pc.combat, summary, pc.level)
  );
  const [trackers, setTrackers] = useState<ResourceTracker[]>(
    () => pc.trackers ?? []
  );
  const [hpAmount, setHpAmount] = useState<string>("5");
  const [newTrackerLabel, setNewTrackerLabel] = useState<string>("");
  const [newTrackerMax, setNewTrackerMax] = useState<string>("3");
  const [newTrackerReset, setNewTrackerReset] =
    useState<ResourceResetMode>("long");
  const [addingTracker, setAddingTracker] = useState<boolean>(false);

  const [skillsExpanded, setSkillsExpanded] = useState<boolean>(
    () => !Platform.isMobile
  );
  const [onlyProficientSkills, setOnlyProficientSkills] =
    useState<boolean>(false);
  const [attacksExpanded, setAttacksExpanded] = useState<boolean>(true);
  const [spellsExpanded, setSpellsExpanded] = useState<boolean>(true);

  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingSyncUntilRef = useRef<number>(0);
  const lastPcPathRef = useRef<string>(pc.path);

  useEffect(() => {
    const switchedPc = lastPcPathRef.current !== pc.path;
    lastPcPathRef.current = pc.path;
    if (!switchedPc && Date.now() < pendingSyncUntilRef.current) {
      return;
    }
    setCombat(normalizeCombatState(pc.combat, pc.sheetSummary, pc.level));
    setTrackers(pc.trackers ?? []);
  }, [pc.path, pc.combat, pc.trackers, pc.sheetSummary, pc.level]);

  const persistCombatAndTrackers = useCallback(
    (nextCombat: CharacterCombatState, nextTrackers: ResourceTracker[]) => {
      pendingSyncUntilRef.current = Date.now() + 900;
      const targetPath = pc.path;
      writeQueueRef.current = writeQueueRef.current
        .then(async () => {
          await updateEntityFrontmatter(app, targetPath, {
            combat: nextCombat,
            trackers: nextTrackers,
          });
        })
        .catch(() => {
          new Notice(t("sheets.native.saveError"));
        });
    },
    [app, pc.path, t]
  );

  const updateCombat = useCallback(
    (updater: (prev: CharacterCombatState) => CharacterCombatState) => {
      setCombat((prev) => {
        const next = updater(prev);
        persistCombatAndTrackers(next, trackers);
        return next;
      });
    },
    [persistCombatAndTrackers, trackers]
  );

  const updateTrackers = useCallback(
    (updater: (prev: ResourceTracker[]) => ResourceTracker[]) => {
      setTrackers((prev) => {
        const next = updater(prev);
        persistCombatAndTrackers(combat, next);
        return next;
      });
    },
    [persistCombatAndTrackers, combat]
  );

  const handleShortRest = useCallback(() => {
    const res = applyShortRest(combat, trackers);
    setCombat(res.combat);
    setTrackers(res.trackers);
    persistCombatAndTrackers(res.combat, res.trackers);
    new Notice(t("charPane.shortRestNotice"));
  }, [combat, trackers, persistCombatAndTrackers, t]);

  const handleLongRest = useCallback(() => {
    const res = applyLongRest(combat, trackers);
    setCombat(res.combat);
    setTrackers(res.trackers);
    persistCombatAndTrackers(res.combat, res.trackers);
    new Notice(t("charPane.longRestNotice"));
  }, [combat, trackers, persistCombatAndTrackers, t]);

  const parsedHpDelta = useMemo(() => {
    const n = Number.parseInt(hpAmount, 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  }, [hpAmount]);

  const displayName = summary?.name || pc.title;
  const displayClass = summary?.classSummary || pc.className;
  const displayLevel = summary?.level ?? pc.level;
  const displayRace = summary?.race || combat.race;
  const displayAc = summary?.ac ?? combat.ac;
  const displayInit =
    summary?.initiative !== undefined
      ? formatMod(summary.initiative)
      : combat.initiative;
  const displaySpeed =
    summary?.speed !== undefined ? `${summary.speed} ft` : undefined;
  const displayProfBonus =
    summary?.proficiencyBonus !== undefined
      ? `+${summary.proficiencyBonus}`
      : displayLevel !== undefined
      ? `+${Math.ceil(displayLevel / 4) + 1}`
      : undefined;
  const displaySpellDc =
    summary?.spellcasting?.spellSaveDc ?? combat.spellDc;

  const hpPct = Math.max(
    0,
    Math.min(100, Math.round((combat.hp / Math.max(1, combat.maxHp)) * 100))
  );

  const visibleSkills = useMemo(() => {
    const list = summary?.skills ?? [];
    if (!onlyProficientSkills) return list;
    return list.filter((sk) => sk.level !== "none");
  }, [summary?.skills, onlyProficientSkills]);

  const abilityLabel = useCallback(
    (key: Dnd5eAbilityKey): string => t(`sheets.ability.${key}` as TranslationKey),
    [t]
  );

  const handleAddTrackerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTrackerLabel.trim();
    if (!trimmed) return;
    const maxVal = Math.max(1, Number.parseInt(newTrackerMax, 10) || 1);
    updateTrackers((prev) =>
      addTracker(prev, {
        label: trimmed,
        max: maxVal,
        resetOn: newTrackerReset,
      })
    );
    setNewTrackerLabel("");
    setNewTrackerMax("3");
    setAddingTracker(false);
  };

  const hasRightColumn = Boolean(
    (summary?.skills && summary.skills.length > 0) ||
      (summary?.attacks && summary.attacks.length > 0) ||
      summary?.spellcasting
  );

  const showBanner = Platform.isMobile || !hideDesktopBanner;

  return (
    <div className="rvh-native-sheet">
      {/* Contextual Mobile / Native Mode Banner */}
      {showBanner && (
        <div className="rvh-native-sheet-banner">
          <div className="rvh-native-sheet-banner-text">
            <IconSparkles size={14} />
            <span>
              {Platform.isMobile
                ? t("sheets.mobileNotice")
                : pluginAvailableOnDesktop
                ? t("sheets.nativePreviewNotice")
                : t("sheets.pluginMissingNotice")}
            </span>
          </div>
          {pluginAvailableOnDesktop && pc.characterId && onSwitchToEmbedded && (
            <button
              type="button"
              className="rvh-btn rvh-btn--secondary rvh-btn--sm"
              onClick={onSwitchToEmbedded}
            >
              <IconShield size={13} />
              <span>{t("sheets.mode.embedded")}</span>
            </button>
          )}
        </div>
      )}

      {/* Hero Header Card */}
      <header className="rvh-native-sheet-hero">
        <div className="rvh-native-sheet-portrait">
          {portraitSrc ? (
            <img src={portraitSrc} alt={displayName} />
          ) : (
            <div className="rvh-native-sheet-portrait-placeholder">
              <IconShield size={28} />
            </div>
          )}
        </div>
        <div className="rvh-native-sheet-identity">
          <div className="rvh-native-sheet-title-row">
            <h2 className="rvh-native-sheet-name">{displayName}</h2>
            {summary?.edition && (
              <span className="rvh-chip rvh-chip--accent">
                5e {summary.edition}
              </span>
            )}
            {summary?.inspiration && (
              <span className="rvh-chip rvh-chip--gold">
                <IconSparkles size={11} /> {t("sheets.native.inspiration")}
              </span>
            )}
          </div>
          <div className="rvh-native-sheet-subtitle">
            {[
              displayRace,
              displayClass,
              displayLevel !== undefined
                ? `${t("sheets.native.levelShort")} ${displayLevel}`
                : undefined,
              summary?.background,
            ]
              .filter(Boolean)
              .join(" · ") || t("sheets.native.noBuildInfo")}
          </div>
          {campaignTitle && (
            <div className="rvh-native-sheet-campaign">{campaignTitle}</div>
          )}
          {summary?.conditions && summary.conditions.length > 0 && (
            <div className="rvh-native-sheet-conditions">
              {summary.conditions.map((cond) => (
                <span key={cond} className="rvh-chip rvh-chip--danger">
                  {cond}
                </span>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Combat Vitals Strip */}
      <section className="rvh-native-sheet-vitals-grid">
        <div className="rvh-native-vital-card">
          <span className="rvh-native-vital-label">{t("sheets.native.ac")}</span>
          <strong className="rvh-native-vital-value">
            {displayAc !== undefined ? displayAc : "—"}
          </strong>
        </div>
        <div className="rvh-native-vital-card">
          <span className="rvh-native-vital-label">
            {t("sheets.native.initiative")}
          </span>
          <strong className="rvh-native-vital-value">
            {displayInit ?? "—"}
          </strong>
        </div>
        <div className="rvh-native-vital-card">
          <span className="rvh-native-vital-label">
            {t("sheets.native.speed")}
          </span>
          <strong className="rvh-native-vital-value">
            {displaySpeed ?? "—"}
          </strong>
        </div>
        <div className="rvh-native-vital-card">
          <span className="rvh-native-vital-label">
            {t("sheets.native.proficiency")}
          </span>
          <strong className="rvh-native-vital-value">
            {displayProfBonus ?? "—"}
          </strong>
        </div>
        {displaySpellDc !== undefined && (
          <div className="rvh-native-vital-card">
            <span className="rvh-native-vital-label">
              {t("sheets.native.spellDc")}
            </span>
            <strong className="rvh-native-vital-value">{displaySpellDc}</strong>
          </div>
        )}
        {summary?.exhaustion !== undefined && summary.exhaustion > 0 && (
          <div className="rvh-native-vital-card rvh-native-vital-card--warn">
            <span className="rvh-native-vital-label">
              {t("sheets.native.exhaustion")}
            </span>
            <strong className="rvh-native-vital-value">
              {summary.exhaustion}
            </strong>
          </div>
        )}
      </section>

      {/* Main Responsive Body (2-column when right column has skills/attacks/spells, else full width) */}
      <div
        className={
          hasRightColumn
            ? "rvh-native-sheet-columns"
            : "rvh-native-sheet-columns rvh-native-sheet-columns--single"
        }
      >
        {/* Left Column: HP, Rests, Death Saves, Trackers, Abilities & Saves */}
        <div className="rvh-native-sheet-col">
          {/* Interactive HP & Rests Card */}
          <section className="rvh-native-section">
            <div className="rvh-native-section-head">
              <h3>
                <IconHeartPulse size={15} />
                <span>{t("sheets.native.hitPoints")}</span>
              </h3>
              <div className="rvh-native-rest-actions">
                <button
                  type="button"
                  className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                  onClick={handleShortRest}
                  title={t("charPane.shortRest")}
                >
                  <IconSun size={13} />
                  <span>{t("charPane.shortRest")}</span>
                </button>
                <button
                  type="button"
                  className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                  onClick={handleLongRest}
                  title={t("charPane.longRest")}
                >
                  <IconMoon size={13} />
                  <span>{t("charPane.longRest")}</span>
                </button>
              </div>
            </div>

            <div className="rvh-native-hp-display">
              <div className="rvh-native-hp-numbers">
                <span className="rvh-native-hp-current">{combat.hp}</span>
                <span className="rvh-native-hp-sep">/</span>
                <span className="rvh-native-hp-max">{combat.maxHp}</span>
                {combat.tempHp > 0 && (
                  <span className="rvh-native-hp-temp">
                    +{combat.tempHp} {t("charPane.temp")}
                  </span>
                )}
              </div>
              <div className="rvh-native-hp-bar">
                <div
                  className={
                    hpPct <= 25
                      ? "rvh-native-hp-fill rvh-native-hp-fill--low"
                      : hpPct <= 50
                      ? "rvh-native-hp-fill rvh-native-hp-fill--mid"
                      : "rvh-native-hp-fill"
                  }
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>

            <div className="rvh-native-hp-controls">
              <button
                type="button"
                className="rvh-btn rvh-btn--danger rvh-btn--sm"
                onClick={() =>
                  updateCombat((prev) => applyDamage(prev, parsedHpDelta))
                }
              >
                <IconMinus size={13} />
                <span>{t("charPane.damage")}</span>
              </button>
              <input
                type="number"
                min={1}
                max={999}
                className="rvh-input rvh-native-hp-input"
                value={hpAmount}
                onChange={(e) => setHpAmount(e.target.value)}
                aria-label={t("sheets.native.hpAmount")}
              />
              <button
                type="button"
                className="rvh-btn rvh-btn--primary rvh-btn--sm"
                onClick={() =>
                  updateCombat((prev) => applyHeal(prev, parsedHpDelta))
                }
              >
                <IconPlus size={13} />
                <span>{t("charPane.heal")}</span>
              </button>
              <button
                type="button"
                className="rvh-btn rvh-btn--secondary rvh-btn--sm"
                onClick={() =>
                  updateCombat((prev) => applyTempHp(prev, parsedHpDelta))
                }
                title={t("charPane.temp")}
              >
                <IconShield size={13} />
                <span>{t("charPane.temp")}</span>
              </button>
            </div>

            {/* Hit Dice & Death Saves */}
            <div className="rvh-native-subcombat-row">
              <div className="rvh-native-hitdice">
                <span className="rvh-native-mini-label">
                  {t("charPane.hitDice")} ({combat.hitDieType})
                </span>
                <div className="rvh-native-pip-row">
                  {Array.from({ length: Math.min(combat.hitDiceTotal, 20) }).map(
                    (_, i) => {
                      const remaining = combat.hitDiceTotal - combat.hitDiceUsed;
                      const filled = i < remaining;
                      return (
                        <button
                          key={i}
                          type="button"
                          className={
                            filled
                              ? "rvh-native-pip rvh-native-pip--filled"
                              : "rvh-native-pip"
                          }
                          onClick={() =>
                            updateCombat((prev) => toggleHitDie(prev, i))
                          }
                          aria-label={`${t("charPane.hitDice")} ${i + 1}`}
                        />
                      );
                    }
                  )}
                </div>
              </div>

              <div className="rvh-native-deathsaves">
                <span className="rvh-native-mini-label">
                  {t("charPane.deathSaves")}
                </span>
                <div className="rvh-native-deathsaves-groups">
                  <div className="rvh-native-pip-row">
                    {[0, 1, 2].map((i) => (
                      <button
                        key={`s-${i}`}
                        type="button"
                        className={
                          i < combat.deathSuccesses
                            ? "rvh-native-pip rvh-native-pip--success"
                            : "rvh-native-pip"
                        }
                        onClick={() =>
                          updateCombat((prev) =>
                            toggleDeathSave(prev, "success", i)
                          )
                        }
                        title={t("charPane.deathSuccesses")}
                      />
                    ))}
                  </div>
                  <div className="rvh-native-pip-row">
                    {[0, 1, 2].map((i) => (
                      <button
                        key={`f-${i}`}
                        type="button"
                        className={
                          i < combat.deathFailures
                            ? "rvh-native-pip rvh-native-pip--failure"
                            : "rvh-native-pip"
                        }
                        onClick={() =>
                          updateCombat((prev) =>
                            toggleDeathSave(prev, "failure", i)
                          )
                        }
                        title={t("charPane.deathFailures")}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 6 Abilities & Saving Throws */}
          <section className="rvh-native-section">
            <div className="rvh-native-section-head">
              <h3>
                <IconZap size={15} />
                <span>{t("sheets.native.abilitiesAndSaves")}</span>
              </h3>
            </div>
            {summary?.abilities ? (
              <div className="rvh-native-abilities-grid">
                {ABILITY_ORDER.map((key) => {
                  const ab = summary.abilities?.[key];
                  const save = summary.savingThrows?.[key];
                  return (
                    <div key={key} className="rvh-native-ability-card">
                      <span className="rvh-native-ability-label">
                        {abilityLabel(key)}
                      </span>
                      <strong className="rvh-native-ability-mod">
                        {ab ? formatMod(ab.mod) : "—"}
                      </strong>
                      <span className="rvh-native-ability-score">
                        {ab ? ab.score : "—"}
                      </span>
                      {save && (
                        <span
                          className={
                            save.proficient
                              ? "rvh-native-save-pill rvh-native-save-pill--prof"
                              : "rvh-native-save-pill"
                          }
                          title={t("sheets.native.savingThrow")}
                        >
                          {save.proficient && <IconCheck size={10} />}
                          <span>
                            {t("sheets.native.saveShort")}{" "}
                            {formatMod(save.mod)}
                          </span>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="rvh-native-empty-hint">
                {t("sheets.native.noAbilitiesHint")}
              </p>
            )}
          </section>

          {/* Interactive Resource Trackers */}
          <section className="rvh-native-section">
            <div className="rvh-native-section-head">
              <h3>
                <IconFlame size={15} />
                <span>{t("charPane.trackersTitle")}</span>
              </h3>
              <button
                type="button"
                className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                onClick={() => setAddingTracker((prev) => !prev)}
              >
                <IconPlus size={13} />
                <span>{t("charPane.addTracker")}</span>
              </button>
            </div>

            {addingTracker && (
              <form
                className="rvh-native-tracker-form"
                onSubmit={handleAddTrackerSubmit}
              >
                <input
                  type="text"
                  className="rvh-input"
                  placeholder={t("charPane.trackerNamePlaceholder")}
                  value={newTrackerLabel}
                  onChange={(e) => setNewTrackerLabel(e.target.value)}
                />
                <input
                  type="number"
                  min={1}
                  max={99}
                  className="rvh-input rvh-native-tracker-max"
                  value={newTrackerMax}
                  onChange={(e) => setNewTrackerMax(e.target.value)}
                />
                <select
                  className="rvh-input"
                  value={newTrackerReset}
                  onChange={(e) =>
                    setNewTrackerReset(e.target.value as ResourceResetMode)
                  }
                >
                  <option value="short">{t("charPane.reset.short")}</option>
                  <option value="long">{t("charPane.reset.long")}</option>
                  <option value="manual">{t("charPane.reset.manual")}</option>
                </select>
                <button type="submit" className="rvh-btn rvh-btn--primary rvh-btn--sm">
                  {t("action.save")}
                </button>
              </form>
            )}

            {trackers.length === 0 ? (
              <p className="rvh-native-empty-hint">
                {t("charPane.trackersEmpty")}
              </p>
            ) : (
              <div className="rvh-native-trackers-list">
                {trackers.map((tr) => (
                  <div key={tr.id} className="rvh-native-tracker-row">
                    <div className="rvh-native-tracker-meta">
                      <strong>{tr.label}</strong>
                      <span className="rvh-native-tracker-reset">
                        {t(`charPane.reset.${tr.resetOn}` as TranslationKey)}
                      </span>
                    </div>
                    <div className="rvh-native-tracker-controls">
                      <button
                        type="button"
                        className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                        onClick={() =>
                          updateTrackers((prev) => adjustTracker(prev, tr.id, -1))
                        }
                        disabled={tr.current <= 0}
                        aria-label="-1"
                      >
                        <IconMinus size={12} />
                      </button>
                      <span className="rvh-native-tracker-count">
                        {tr.current}/{tr.max}
                      </span>
                      <button
                        type="button"
                        className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                        onClick={() =>
                          updateTrackers((prev) => adjustTracker(prev, tr.id, 1))
                        }
                        disabled={tr.current >= tr.max}
                        aria-label="+1"
                      >
                        <IconPlus size={12} />
                      </button>
                      <button
                        type="button"
                        className="rvh-btn rvh-btn--ghost rvh-btn--sm"
                        onClick={() =>
                          updateTrackers((prev) => removeTracker(prev, tr.id))
                        }
                        title={t("action.delete")}
                        aria-label={t("action.delete")}
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Skills, Attacks/Actions, Spells & Slots */}
        {hasRightColumn && (
          <div className="rvh-native-sheet-col">
          {/* Skills Section */}
          {summary?.skills && summary.skills.length > 0 && (
            <section className="rvh-native-section">
              <div className="rvh-native-section-head">
                <button
                  type="button"
                  className="rvh-native-collapse-btn"
                  onClick={() => setSkillsExpanded((prev) => !prev)}
                >
                  {skillsExpanded ? (
                    <IconChevronDown size={14} />
                  ) : (
                    <IconChevronRight size={14} />
                  )}
                  <h3>{t("sheets.native.skills")}</h3>
                </button>
                {skillsExpanded && (
                  <button
                    type="button"
                    className={
                      onlyProficientSkills
                        ? "rvh-btn rvh-btn--primary rvh-btn--sm"
                        : "rvh-btn rvh-btn--ghost rvh-btn--sm"
                    }
                    onClick={() => setOnlyProficientSkills((prev) => !prev)}
                  >
                    {onlyProficientSkills
                      ? t("sheets.native.skillsProficientOnly")
                      : t("sheets.native.skillsAll")}
                  </button>
                )}
              </div>

              {skillsExpanded && (
                <div className="rvh-native-skills-list">
                  {visibleSkills.map((sk) => (
                    <div
                      key={sk.id}
                      className={
                        sk.level !== "none"
                          ? "rvh-native-skill-row rvh-native-skill-row--prof"
                          : "rvh-native-skill-row"
                      }
                    >
                      <span
                        className={`rvh-native-skill-dot rvh-native-skill-dot--${sk.level}`}
                        title={sk.level}
                      />
                      <span className="rvh-native-skill-name">{sk.name}</span>
                      <span className="rvh-native-skill-ab">
                        {abilityLabel(sk.ability)}
                      </span>
                      <strong className="rvh-native-skill-mod">
                        {formatMod(sk.mod)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Attacks & Actions */}
          {summary?.attacks && summary.attacks.length > 0 && (
            <section className="rvh-native-section">
              <div className="rvh-native-section-head">
                <button
                  type="button"
                  className="rvh-native-collapse-btn"
                  onClick={() => setAttacksExpanded((prev) => !prev)}
                >
                  {attacksExpanded ? (
                    <IconChevronDown size={14} />
                  ) : (
                    <IconChevronRight size={14} />
                  )}
                  <h3>
                    <IconSword size={14} />
                    <span>{t("sheets.native.attacks")}</span>
                  </h3>
                </button>
              </div>
              {attacksExpanded && (
                <div className="rvh-native-attacks-list">
                  {summary.attacks.map((atk, idx) => (
                    <div key={`${atk.name}-${idx}`} className="rvh-native-attack-row">
                      <div className="rvh-native-attack-main">
                        <strong>{atk.name}</strong>
                        {atk.kind && (
                          <span className="rvh-native-attack-kind">
                            {atk.kind}
                          </span>
                        )}
                      </div>
                      <div className="rvh-native-attack-stats">
                        {atk.attackBonus && (
                          <span className="rvh-chip rvh-chip--accent">
                            {atk.attackBonus}
                          </span>
                        )}
                        {atk.damage && (
                          <span className="rvh-chip">{atk.damage}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Spells & Spell Slots */}
          {summary?.spellcasting && (
            <section className="rvh-native-section">
              <div className="rvh-native-section-head">
                <button
                  type="button"
                  className="rvh-native-collapse-btn"
                  onClick={() => setSpellsExpanded((prev) => !prev)}
                >
                  {spellsExpanded ? (
                    <IconChevronDown size={14} />
                  ) : (
                    <IconChevronRight size={14} />
                  )}
                  <h3>
                    <IconSparkles size={14} />
                    <span>{t("sheets.native.spellcasting")}</span>
                  </h3>
                </button>
                <div className="rvh-native-spell-meta">
                  {summary.spellcasting.spellSaveDc !== undefined && (
                    <span className="rvh-chip">
                      {t("sheets.native.spellDc")}{" "}
                      {summary.spellcasting.spellSaveDc}
                    </span>
                  )}
                  {summary.spellcasting.spellAttackBonus !== undefined && (
                    <span className="rvh-chip">
                      {t("sheets.native.spellAtk")}{" "}
                      {formatMod(summary.spellcasting.spellAttackBonus)}
                    </span>
                  )}
                </div>
              </div>

              {spellsExpanded && (
                <div className="rvh-native-spell-body">
                  {summary.spellcasting.slotPools.length > 0 && (
                    <div className="rvh-native-slots-grid">
                      {summary.spellcasting.slotPools.map((pool, idx) => (
                        <div
                          key={`${pool.level}-${pool.kind ?? idx}`}
                          className="rvh-native-slot-chip"
                        >
                          <span className="rvh-native-slot-lvl">
                            {t("sheets.native.slotCircle", {
                              level: pool.level,
                            })}
                          </span>
                          <strong>
                            {pool.current}/{pool.max}
                          </strong>
                        </div>
                      ))}
                    </div>
                  )}

                  {summary.spellcasting.spells.length > 0 && (
                    <div className="rvh-native-spells-list">
                      {summary.spellcasting.spells.map((sp, idx) => (
                        <div
                          key={`${sp.name}-${idx}`}
                          className="rvh-native-spell-row"
                        >
                          <span className="rvh-native-spell-lvl">
                            {sp.level === 0
                              ? t("sheets.native.cantripShort")
                              : `${sp.level}º`}
                          </span>
                          <span className="rvh-native-spell-name">{sp.name}</span>
                          <div className="rvh-native-spell-tags">
                            {sp.prepared && (
                              <span className="rvh-chip rvh-chip--accent">
                                {t("sheets.native.preparedShort")}
                              </span>
                            )}
                            {sp.concentration && (
                              <span className="rvh-chip">C</span>
                            )}
                            {sp.ritual && <span className="rvh-chip">R</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
          </div>
        )}
      </div>
    </div>
  );
};
