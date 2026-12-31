import { TFile, type App } from "obsidian";
import {
  buildStarterBackpackFromSheet,
  normalizeBackpackState,
  normalizeCurrencyPouch,
  serializeBackpackState,
} from "../data/inventory";
import { serializeFrontmatter, toWikilink } from "../data/schema";
import type {
  BackpackItemEntry,
  CampaignRecord,
  CharacterBackpackState,
  CurrencyPouch,
  HubSettings,
  PcRecord,
  WeightUnit,
} from "../data/types";
import { ensureFolderExists, sanitizeFileName } from "./frontmatterWriter";

function isGenericPcFolder(folder: string): boolean {
  const last = folder.split("/").pop()?.toLowerCase() ?? "";
  return (
    !folder ||
    last === "pcs" ||
    last === "personagens" ||
    last === "grupo" ||
    last === "party"
  );
}

export function resolveBackpackNoteTargetPath(pc: PcRecord): string {
  if (pc.backpackNotePath) return pc.backpackNotePath;
  if (!isGenericPcFolder(pc.folder)) {
    return `${pc.folder}/Mochila.md`;
  }
  const safeName = sanitizeFileName(pc.title || pc.fileName || "Personagem");
  return pc.folder ? `${pc.folder}/${safeName} - Mochila.md` : `${safeName} - Mochila.md`;
}

function hasCurrencyFrontmatterKeys(
  fm: Record<string, unknown> | undefined
): boolean {
  if (!fm) return false;
  return (
    fm.platina !== undefined ||
    fm.ouro !== undefined ||
    fm.prata !== undefined ||
    fm.cobre !== undefined ||
    fm.pp !== undefined ||
    fm.gp !== undefined ||
    fm.sp !== undefined ||
    fm.cp !== undefined
  );
}

export interface LoadedBackpackResult {
  state: CharacterBackpackState;
  notePath: string;
  existed: boolean;
}

/**
 * Loads a character's Markdown-first `Mochila.md` state.
 * - Reads live currency from `Ficha.md` when present so both stay 100% synced.
 * - When `Mochila.md` does not exist yet, gracefully seeds starter gear & mount
 *   containers from `Ficha.md` (weapons, shield, armor, mount, coins).
 */
export async function loadCharacterBackpack(
  app: App,
  pc: PcRecord,
  defaultUnit: WeightUnit = "kg"
): Promise<LoadedBackpackResult> {
  const notePath = resolveBackpackNoteTargetPath(pc);
  const existingFile = app.vault.getAbstractFileByPath(notePath);

  let sheetFm: Record<string, unknown> | undefined;
  let sheetBody = "";
  if (pc.sheetNotePath) {
    const sf = app.vault.getAbstractFileByPath(pc.sheetNotePath);
    if (sf instanceof TFile) {
      const cache = app.metadataCache.getFileCache(sf);
      sheetFm = cache?.frontmatter as Record<string, unknown> | undefined;
      try {
        sheetBody = await app.vault.cachedRead(sf);
      } catch {
        sheetBody = "";
      }
    }
  }

  if (existingFile instanceof TFile) {
    const cache = app.metadataCache.getFileCache(existingFile);
    const fm = cache?.frontmatter as Record<string, unknown> | undefined;
    const state = normalizeBackpackState(fm, defaultUnit);
    if (hasCurrencyFrontmatterKeys(sheetFm)) {
      state.currency = normalizeCurrencyPouch(sheetFm);
    }
    return { state, notePath: existingFile.path, existed: true };
  }

  const starter = buildStarterBackpackFromSheet(sheetFm, sheetBody, defaultUnit);
  return { state: starter, notePath, existed: false };
}

/**
 * Persists a character's backpack state cleanly to `Mochila.md` frontmatter
 * (preserving unknown YAML keys & Markdown body) and syncs currency back to `Ficha.md`.
 */
export async function saveCharacterBackpack(
  app: App,
  pc: PcRecord,
  state: CharacterBackpackState
): Promise<string> {
  const notePath = resolveBackpackNoteTargetPath(pc);
  const folder = notePath.includes("/")
    ? notePath.slice(0, notePath.lastIndexOf("/"))
    : "";
  if (folder) {
    await ensureFolderExists(app, folder);
  }

  let file = app.vault.getAbstractFileByPath(notePath);
  if (!(file instanceof TFile)) {
    const initialHeader = [
      "---",
      "type: backpack",
      `backpack_for: "${toWikilink(pc.title)}"`,
      ...(pc.campaign ? [`campaign: "${pc.campaign.replace(/"/g, '\\"')}"`] : []),
      "---",
      "",
      `# Mochila — ${pc.title}`,
      "",
      "Anotações livres sobre equipamentos, espólios e itens especiais.",
      "",
    ].join("\n");
    file = await app.vault.create(notePath, initialHeader);
  }

  if (file instanceof TFile) {
    const serialized = serializeBackpackState(state);
    await app.fileManager.processFrontMatter(
      file,
      (fm: Record<string, unknown>) => {
        fm.type = "backpack";
        fm.backpack_for = toWikilink(pc.title);
        if (pc.campaign && !fm.campaign) {
          fm.campaign = pc.campaign;
        }
        fm.weight_unit = serialized.weight_unit;
        fm.carry_capacity = serialized.carry_capacity;
        fm.attunement_max = serialized.attunement_max;
        fm.currency = serialized.currency;
        fm.containers = serialized.containers;
        fm.items = serialized.items;
      }
    );
  }

  await syncCurrencyToSheetNote(app, pc, state.currency);
  return notePath;
}

export async function syncCurrencyToSheetNote(
  app: App,
  pc: PcRecord,
  currency: CurrencyPouch
): Promise<void> {
  if (!pc.sheetNotePath) return;
  const sf = app.vault.getAbstractFileByPath(pc.sheetNotePath);
  if (!(sf instanceof TFile)) return;

  // Skip touching Ficha.md if frontmatter currency is already identical
  const cachedFm = app.metadataCache.getFileCache(sf)?.frontmatter as
    | Record<string, unknown>
    | undefined;
  if (cachedFm) {
    const cachedUsesEn =
      cachedFm.platina === undefined &&
      cachedFm.ouro === undefined &&
      cachedFm.prata === undefined &&
      cachedFm.cobre === undefined &&
      (cachedFm.gp !== undefined ||
        cachedFm.sp !== undefined ||
        cachedFm.cp !== undefined);
    const same = cachedUsesEn
      ? cachedFm.pp === currency.pl &&
        cachedFm.gp === currency.po &&
        cachedFm.sp === currency.pp &&
        cachedFm.cp === currency.pc
      : cachedFm.platina === currency.pl &&
        cachedFm.ouro === currency.po &&
        cachedFm.prata === currency.pp &&
        cachedFm.cobre === currency.pc;
    if (same) return;
  }

  await app.fileManager.processFrontMatter(
    sf,
    (fm: Record<string, unknown>) => {
      const usesEnKeys =
        fm.platina === undefined &&
        fm.ouro === undefined &&
        fm.prata === undefined &&
        fm.cobre === undefined &&
        (fm.gp !== undefined || fm.sp !== undefined || fm.cp !== undefined);

      if (usesEnKeys) {
        fm.pp = currency.pl;
        fm.gp = currency.po;
        fm.sp = currency.pp;
        fm.cp = currency.pc;
      } else {
        fm.platina = currency.pl;
        fm.ouro = currency.po;
        fm.prata = currency.pp;
        fm.cobre = currency.pc;
      }
    }
  );
}

export interface CreateVaultItemNoteParams {
  scope: "compendium" | "campaign";
  settings: HubSettings;
  campaign?: CampaignRecord;
  holderName?: string;
  weightUnit?: WeightUnit;
  item: Pick<
    BackpackItemEntry,
    | "name"
    | "category"
    | "rarity"
    | "weight"
    | "value"
    | "stat"
    | "slot"
    | "requiresAttunement"
    | "chargesMax"
    | "chargesReset"
    | "image"
    | "flavor"
    | "description"
  >;
}

/**
 * Creates a reusable Compendium (`Suplementos/Itens/`) or Campaign Relic (`Campanhas/.../Itens/`)
 * Markdown note directly from the Backpack modal.
 */
export async function createVaultItemNoteFromBackpack(
  app: App,
  params: CreateVaultItemNoteParams
): Promise<TFile> {
  const { scope, settings, campaign, holderName, item } = params;
  const targetFolder =
    scope === "compendium"
      ? `${settings.supplementsFolder}/Itens`
      : campaign?.folderPath
      ? `${campaign.folderPath}/Itens`
      : `${settings.supplementsFolder}/Itens`;

  await ensureFolderExists(app, targetFolder);

  const safeBase = sanitizeFileName(item.name || "Novo Item");
  let filePath = `${targetFolder}/${safeBase}.md`;
  let suffix = 2;
  while (app.vault.getAbstractFileByPath(filePath)) {
    filePath = `${targetFolder}/${safeBase} (${suffix}).md`;
    suffix += 1;
  }

  const fm: Record<string, unknown> = {
    type: "item",
    title: item.name,
    category: item.category,
    rarity: item.rarity,
  };
  if (scope === "campaign" && campaign?.title) {
    fm.campaign = campaign.title;
  }
  if (scope === "campaign" && holderName) {
    fm.holder = toWikilink(holderName);
  }
  if (item.weight > 0) {
    fm.weight = item.weight;
    fm.weight_unit = params.weightUnit ?? settings.weightUnit ?? "kg";
  }
  if (item.value) fm.value = item.value;
  if (item.stat) fm.stat = item.stat;
  if (item.slot) fm.slot = item.slot;
  if (item.requiresAttunement) fm.attunement = true;
  if (item.chargesMax !== undefined && item.chargesMax > 0) {
    fm.charges = item.chargesMax;
    if (item.chargesReset) fm.charges_reset = item.chargesReset;
  }
  if (item.image) fm.cover = item.image;

  const bodyParts: string[] = [`# ${item.name}`, ""];
  if (item.flavor) {
    bodyParts.push(`*${item.flavor}*`, "");
  }
  if (item.description) {
    bodyParts.push(item.description, "");
  }

  const content = `${serializeFrontmatter(fm)}\n\n${bodyParts.join("\n")}`;
  return app.vault.create(filePath, content);
}
