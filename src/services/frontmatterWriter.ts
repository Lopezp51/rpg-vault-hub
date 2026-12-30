import type { App, TFile } from "obsidian";
import {
  serializeCombatForFrontmatter,
  serializeTrackersForFrontmatter,
  type CharacterCombatState,
  type ResourceTracker,
} from "../data/characterTrackers";
import { serializeGrimoireConfig } from "../data/grimoire";
import {
  buildCanonicalFrontmatter,
  formatSessionFileName,
  serializeFrontmatter,
  toWikilink,
  type CanonicalFrontmatterInput,
} from "../data/schema";
import type {
  CampaignRecord,
  CampaignRole,
  EntityType,
  GrimoireConfig,
  HubSettings,
} from "../data/types";

export function sanitizeFileName(name: string): string {
  return name
    .trim()
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/\.+$/g, "")
    .trim();
}

export async function ensureFolderExists(
  app: App,
  folderPath: string
): Promise<void> {
  const clean = folderPath.replace(/^\/+|\/+$/g, "");
  if (!clean) return;
  const segments = clean.split("/");
  let current = "";
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment;
    const existing = app.vault.getAbstractFileByPath(current);
    if (!existing) {
      try {
        await app.vault.createFolder(current);
      } catch {
        // Ignore race condition if folder was just created
      }
    }
  }
}

export function getEntityTargetFolder(
  type: EntityType,
  settings: HubSettings,
  campaign?: CampaignRecord
): string {
  if (type === "monster" && !campaign) {
    return `${settings.supplementsFolder}/Bestiario`;
  }
  const campaignRoot =
    campaign?.folderPath ??
    `${settings.campaignsFolder}/${sanitizeFileName(campaign?.title ?? "Nova Campanha")}`;

  switch (type) {
    case "campaign":
      return campaignRoot;
    case "session":
      return `${campaignRoot}/Sessoes`;
    case "npc":
      return `${campaignRoot}/NPCs`;
    case "pc":
      return `${campaignRoot}/PCs`;
    case "location":
      return `${campaignRoot}/Locais`;
    case "lore":
      return `${campaignRoot}/Lore`;
    case "item":
      return `${campaignRoot}/Itens`;
    case "monster":
      return `${campaignRoot}/Bestiario`;
  }
}

function buildDefaultBody(
  type: EntityType,
  title: string,
  campaignRole: CampaignRole = "player"
): string {
  switch (type) {
    case "campaign":
      return `# ${title}\n\n## Premissa\n\nDescreva aqui a premissa, o tom e os ganchos iniciais da campanha.\n`;
    case "session":
      if (campaignRole === "gm") {
        return [
          `# ${title}`,
          "",
          "> [!read-aloud] Cena de Abertura",
          "> Descreva o que os jogadores veem, ouvem e sentem ao iniciar este capítulo.",
          "",
          "## Cenas & Encontros",
          "",
          "- ",
          "",
          "> [!gm-secret] Bastidores do Mestre",
          "> Segredos, motivações ocultas e pistas que só o Mestre conhece.",
          "",
          "## Resumo da Sessão",
          "",
          "Registre após a mesa o que realmente aconteceu.",
          "",
        ].join("\n");
      }
      return [
        `# ${title}`,
        "",
        "## Anotações de Sessão",
        "",
        "- ",
        "",
        "## Resumo da Sessão",
        "",
        "Resumo objetivo dos principais acontecimentos e decisões do grupo.",
        "",
        "## Sessão Completa",
        "",
        "Narrativa completa da sessão.",
        "",
      ].join("\n");
    case "npc":
      return `# ${title}\n\n## Aparência & Primeira Impressão\n\n\n## Motivações & Vínculos\n\n`;
    case "pc":
      return `# ${title}\n\n## História & Conceito\n\n\n## Objetivos Pessoais\n\n`;
    case "location":
      return `# ${title}\n\n## Descrição\n\n\n## Pontos de Interesse\n\n`;
    case "lore":
      return `# ${title}\n\n## Visão Geral\n\n\n## Influência & Segredos\n\n`;
    case "item":
      return `# ${title}\n\n## Descrição & Propriedades\n\n\n## História do Item\n\n`;
    case "monster":
      return `# ${title}\n\n## Comportamento & Habitat\n\n\n## Habilidades & Táticas\n\n`;
  }
}

export interface CreateEntityParams {
  input: CanonicalFrontmatterInput;
  settings: HubSettings;
  campaign?: CampaignRecord;
  customFileName?: string;
}

export async function createEntityNote(
  app: App,
  params: CreateEntityParams
): Promise<TFile> {
  const { input, settings, campaign } = params;
  const title = input.title?.trim() || "Sem Título";

  let targetFolder: string;
  let fileBaseName: string;

  if (input.type === "campaign") {
    targetFolder = `${settings.campaignsFolder}/${sanitizeFileName(title)}`;
    fileBaseName = "_campanha";
  } else if (input.type === "session") {
    targetFolder = getEntityTargetFolder("session", settings, campaign);
    const num = input.number ?? 1;
    const prefix = campaign?.role === "gm" ? "Capitulo" : "Sessão";
    fileBaseName = sanitizeFileName(
      params.customFileName || formatSessionFileName(num, prefix)
    );
  } else {
    targetFolder = getEntityTargetFolder(input.type, settings, campaign);
    fileBaseName = sanitizeFileName(params.customFileName || title);
  }

  await ensureFolderExists(app, targetFolder);

  let filePath = `${targetFolder}/${fileBaseName}.md`;
  let suffix = 2;
  while (app.vault.getAbstractFileByPath(filePath)) {
    filePath = `${targetFolder}/${fileBaseName} (${suffix}).md`;
    suffix += 1;
  }

  const fm = buildCanonicalFrontmatter({
    ...input,
    title,
    campaign:
      input.type === "campaign"
        ? undefined
        : input.campaign ?? campaign?.title,
  });

  const body = buildDefaultBody(
    input.type,
    title,
    campaign?.role ?? input.campaignRole ?? "player"
  );
  const fullContent = `${serializeFrontmatter(fm)}\n\n${body}`;

  return app.vault.create(filePath, fullContent);
}

export interface SafeFrontmatterPatch {
  title?: string;
  status?: string;
  role?: string;
  location?: string;
  factions?: string[];
  holder?: string;
  rarity?: string;
  category?: string;
  location_type?: string;
  parent?: string;
  player?: string;
  class?: string;
  level?: number;
  is_mine?: boolean;
  system?: string;
  cr?: string;
  creature_type?: string;
  date?: string;
  number?: number;
  act?: string;
  chapter?: string;
  gm_only?: boolean;
  spoiler?: boolean;
  cover?: string;
  tags?: string[];
  accent?: string;
  setting?: string;
  grimoire?: GrimoireConfig;
  chronicle_grimoire?: GrimoireConfig;
  combat?: CharacterCombatState;
  trackers?: ResourceTracker[];
  sheet_note?: string;
  character_sheet?: string;
  character_id?: string;
  character_name?: string;
  character_level?: number;
  character_edition?: string;
}

/**
 * Updates frontmatter strictly via app.fileManager.processFrontMatter.
 * Unknown YAML keys and the Markdown body are preserved untouched.
 */
export async function updateEntityFrontmatter(
  app: App,
  filePath: string,
  patch: SafeFrontmatterPatch
): Promise<void> {
  const abstract = app.vault.getAbstractFileByPath(filePath);
  if (!abstract || !("extension" in abstract)) {
    throw new Error(`Note not found: ${filePath}`);
  }
  const file = abstract as TFile;

  await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
    const setOrDeleteString = (key: string, val: string | undefined, asLink = false): void => {
      if (val === undefined) return;
      const trimmed = val.trim();
      if (!trimmed) {
        delete fm[key];
      } else {
        fm[key] = asLink ? toWikilink(trimmed) : trimmed;
      }
    };

    const setOrDeleteArray = (key: string, val: string[] | undefined, asLink = false): void => {
      if (val === undefined) return;
      const cleaned = val
        .map((v) => (asLink ? toWikilink(v) : v.trim()))
        .filter((v) => v.length > 0);
      if (cleaned.length === 0) {
        delete fm[key];
      } else {
        fm[key] = cleaned;
      }
    };

    setOrDeleteString("title", patch.title);
    setOrDeleteString("status", patch.status);
    setOrDeleteString("role", patch.role);
    setOrDeleteString("location", patch.location, true);
    setOrDeleteArray("factions", patch.factions, true);
    setOrDeleteString("holder", patch.holder, true);
    setOrDeleteString("rarity", patch.rarity);
    setOrDeleteString("category", patch.category);
    setOrDeleteString("location_type", patch.location_type);
    setOrDeleteString("parent", patch.parent, true);
    setOrDeleteString("player", patch.player);
    setOrDeleteString("class", patch.class);
    if (patch.level !== undefined) {
      if (Number.isFinite(patch.level) && patch.level > 0) {
        fm.level = Math.floor(patch.level);
      } else {
        delete fm.level;
      }
    }
    if (patch.is_mine !== undefined) {
      if (patch.is_mine) fm.is_mine = true;
      else delete fm.is_mine;
    }
    setOrDeleteString("system", patch.system);
    setOrDeleteString("cr", patch.cr);
    setOrDeleteString("creature_type", patch.creature_type);
    setOrDeleteString("date", patch.date);
    if (patch.number !== undefined) {
      if (Number.isFinite(patch.number) && patch.number > 0) {
        fm.number = Math.floor(patch.number);
      }
    }
    setOrDeleteString("act", patch.act);
    setOrDeleteString("chapter", patch.chapter);
    if (patch.gm_only !== undefined) {
      if (patch.gm_only) fm.gm_only = true;
      else delete fm.gm_only;
    }
    if (patch.spoiler !== undefined) {
      if (patch.spoiler) fm.spoiler = true;
      else delete fm.spoiler;
    }
    setOrDeleteString("cover", patch.cover);
    setOrDeleteArray("tags", patch.tags, false);
    setOrDeleteString("accent", patch.accent);
    setOrDeleteString("setting", patch.setting);
    if (patch.grimoire !== undefined) {
      fm.grimoire = serializeGrimoireConfig(patch.grimoire);
    }
    if (patch.chronicle_grimoire !== undefined) {
      fm.chronicle_grimoire = serializeGrimoireConfig(patch.chronicle_grimoire);
    }
    if (patch.combat !== undefined) {
      fm.combat = serializeCombatForFrontmatter(patch.combat);
    }
    if (patch.trackers !== undefined) {
      if (patch.trackers.length === 0) {
        delete fm.trackers;
      } else {
        fm.trackers = serializeTrackersForFrontmatter(patch.trackers);
      }
    }
    setOrDeleteString("sheet_note", patch.sheet_note);
    setOrDeleteString("character_sheet", patch.character_sheet);
    setOrDeleteString("character_id", patch.character_id);
    setOrDeleteString("character_name", patch.character_name);
    if (patch.character_level !== undefined) {
      if (Number.isFinite(patch.character_level) && patch.character_level > 0) {
        fm.character_level = Math.floor(patch.character_level);
      } else {
        delete fm.character_level;
      }
    }
    setOrDeleteString("character_edition", patch.character_edition);
  });
}
