/**
 * Pure parser that extracts live combat sections (Health/Rests, Spell Slots,
 * and Ability Charges) and frontmatter KPIs from a `ttrpg-ui-toolkit` Markdown
 * character sheet (`Ficha.md`), excluding attributes, skills, and lore text.
 *
 * Kept strictly pure (no `obsidian` import) so it is fully unit-testable.
 */

export interface QuickSheetKpis {
  hp?: number;
  ac?: number;
  initiative?: string;
  spellDc?: number;
  spellAttack?: string;
  spellsPrepared?: number;
  passivePerception?: number;
  level?: number;
  race?: string;
  className?: string;
  subclass?: string;
  alignment?: string;
}

export interface QuickCombatSections {
  healthBlocks: string[];
  spellSlotBlocks: string[];
  chargeBlocks: string[];
  healthMarkdown: string;
  spellSlotsMarkdown: string;
  chargesMarkdown: string;
  hasAnyTtrpgBlocks: boolean;
}

const SPELL_HEADING_REGEX =
  /(?:magia|magias|espa[cç]o|espa[cç]os|spell|spells|slot|slots|conjura|arcano|grim[oó]rio)/i;

const SPELL_STATE_KEY_REGEX =
  /(?:^|[_-])(?:spell_?)?slots?(?:[_-]?\d|$)|(?:^|[_-])espaco(?:[_-]?\d|$)|(?:^|[_-])pact_?slot/i;

const SPELL_LABEL_REGEX =
  /(?:\b[1-9]\s*[º°o]\s*n[ií]vel\b|\b[1-9](?:st|nd|rd|th)\s*(?:level|lvl)\b|\bespa[cç]os?\b|\bspell\s*slots?\b|\bslots?\s*\d|\bc[ií]rculo\b|\bpact\s*magic\b|\bmagia\s*de\s*pacto\b)/i;

function stripFrontmatter(raw: string): string {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

export function extractSheetKpisFromFrontmatter(
  fm: Record<string, unknown> | undefined
): QuickSheetKpis {
  if (!fm) return {};
  const hp = asFiniteNumber(fm.hp ?? fm.maxHp ?? fm.max_hp);
  const ac = asFiniteNumber(fm.ac ?? fm.ca);
  const initiative = asNonEmptyString(
    fm.initiative ?? fm.iniciativa ?? fm.init
  );
  const spellDc = asFiniteNumber(
    fm.spell_dc ?? fm.spellDc ?? fm.cd_magia ?? fm.cdMagia
  );
  const spellAttack = asNonEmptyString(
    fm.spell_attack ?? fm.spellAttack ?? fm.ataque_magico
  );
  const spellsPrepared = asFiniteNumber(
    fm.spells_prepared ?? fm.spellsPrepared ?? fm.magias_preparadas
  );
  const passivePerception = asFiniteNumber(
    fm.passive_perception ?? fm.passivePerception ?? fm.percepcao_passiva
  );
  const level = asFiniteNumber(fm.level ?? fm.nivel);
  const race = asNonEmptyString(fm.race ?? fm.raca);
  const className = asNonEmptyString(fm.class ?? fm.classe);
  const subclass = asNonEmptyString(fm.subclass ?? fm.subclasse);
  const alignment = asNonEmptyString(fm.alignment ?? fm.alinhamento);

  return {
    hp: hp !== undefined ? Math.floor(hp) : undefined,
    ac: ac !== undefined ? Math.floor(ac) : undefined,
    initiative,
    spellDc: spellDc !== undefined ? Math.floor(spellDc) : undefined,
    spellAttack,
    spellsPrepared:
      spellsPrepared !== undefined ? Math.floor(spellsPrepared) : undefined,
    passivePerception:
      passivePerception !== undefined ? Math.floor(passivePerception) : undefined,
    level: level !== undefined ? Math.floor(level) : undefined,
    race,
    className,
    subclass,
    alignment,
  };
}

function isSpellSlotEntry(
  entryText: string,
  headingIsSpellSection: boolean
): boolean {
  const keyMatch = entryText.match(/state_key\s*:\s*["']?([^"'\r\n]+)["']?/i);
  const stateKey = keyMatch?.[1]?.trim() ?? "";
  if (stateKey && SPELL_STATE_KEY_REGEX.test(stateKey)) {
    return true;
  }

  const labelMatch = entryText.match(/label\s*:\s*["']?([^"'\r\n]+)["']?/i);
  const label = labelMatch?.[1]?.trim() ?? "";
  if (label && SPELL_LABEL_REGEX.test(label)) {
    return true;
  }

  return headingIsSpellSection;
}

interface SplitConsumableResult {
  spellSlotBlock?: string;
  chargeBlock?: string;
}

/**
 * Classifies a `consumable` code block into Spell Slots vs Ability Charges.
 * - Pure blocks are preserved verbatim.
 * - Mixed `items:` blocks (e.g. default starter template containing both a
 *   class feature and a spell slot) are cleanly split into two valid blocks.
 */
function classifyConsumableBlock(
  body: string,
  heading: string
): SplitConsumableResult {
  const headingIsSpell = SPELL_HEADING_REGEX.test(heading);
  const fullBlock = `\`\`\`consumable\n${body.trimEnd()}\n\`\`\``;
  const lines = body.replace(/\r\n/g, "\n").split("\n");

  const itemsIdx = lines.findIndex((line) => /^\s*items\s*:\s*$/.test(line));
  if (itemsIdx === -1) {
    return isSpellSlotEntry(body, headingIsSpell)
      ? { spellSlotBlock: fullBlock }
      : { chargeBlock: fullBlock };
  }

  const prefixLines = lines.slice(0, itemsIdx + 1);
  const itemLines = lines.slice(itemsIdx + 1);

  // Detect the indentation of list entries (`- `) directly under `items:`
  let itemIndent: number | null = null;
  for (const line of itemLines) {
    const m = line.match(/^(\s*)-\s+/);
    if (m) {
      itemIndent = m[1].length;
      break;
    }
  }

  if (itemIndent === null) {
    return headingIsSpell
      ? { spellSlotBlock: fullBlock }
      : { chargeBlock: fullBlock };
  }

  const chunks: string[][] = [];
  const trailingLines: string[] = [];
  let currentChunk: string[] | null = null;
  let reachedTrailing = false;

  for (const line of itemLines) {
    if (reachedTrailing) {
      trailingLines.push(line);
      continue;
    }

    const listMatch = line.match(/^(\s*)-\s+/);
    if (listMatch && listMatch[1].length === itemIndent) {
      if (currentChunk) {
        chunks.push(currentChunk);
      }
      currentChunk = [line];
      continue;
    }

    // Top-level sibling key after `items:` (indent <= items: indent and non-empty)
    const trimmed = line.trim();
    const leadingSpaces = line.match(/^(\s*)/)?.[1].length ?? 0;
    if (trimmed.length > 0 && leadingSpaces <= itemIndent && !line.trimStart().startsWith("-")) {
      if (currentChunk) {
        chunks.push(currentChunk);
        currentChunk = null;
      }
      reachedTrailing = true;
      trailingLines.push(line);
      continue;
    }

    if (currentChunk) {
      currentChunk.push(line);
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk);
  }

  if (chunks.length === 0) {
    return headingIsSpell
      ? { spellSlotBlock: fullBlock }
      : { chargeBlock: fullBlock };
  }

  const spellChunks: string[][] = [];
  const chargeChunks: string[][] = [];

  for (const chunk of chunks) {
    const text = chunk.join("\n");
    if (isSpellSlotEntry(text, headingIsSpell)) {
      spellChunks.push(chunk);
    } else {
      chargeChunks.push(chunk);
    }
  }

  // Preserve original block verbatim when all items belong to one bucket
  if (spellChunks.length > 0 && chargeChunks.length === 0) {
    return { spellSlotBlock: fullBlock };
  }
  if (chargeChunks.length > 0 && spellChunks.length === 0) {
    return { chargeBlock: fullBlock };
  }

  const rebuild = (selected: string[][]): string => {
    const merged = [
      ...prefixLines,
      ...selected.flat(),
      ...trailingLines,
    ]
      .join("\n")
      .trimEnd();
    return `\`\`\`consumable\n${merged}\n\`\`\``;
  };

  return {
    spellSlotBlock: spellChunks.length > 0 ? rebuild(spellChunks) : undefined,
    chargeBlock: chargeChunks.length > 0 ? rebuild(chargeChunks) : undefined,
  };
}

export function extractQuickCombatSections(
  rawMarkdown: string
): QuickCombatSections {
  const body = stripFrontmatter(rawMarkdown).replace(/\r\n/g, "\n");
  const lines = body.split("\n");

  const healthBlocks: string[] = [];
  const spellSlotBlocks: string[] = [];
  const chargeBlocks: string[] = [];

  let currentHeading = "";
  let inFence = false;
  let fenceLang = "";
  let fenceLines: string[] = [];

  for (const line of lines) {
    if (!inFence) {
      const headingMatch = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*$/);
      if (headingMatch) {
        currentHeading = headingMatch[1];
        continue;
      }

      const openMatch = line.match(/^\s*```([a-zA-Z0-9_-]+)\s*$/);
      if (openMatch) {
        inFence = true;
        fenceLang = openMatch[1].toLowerCase();
        fenceLines = [];
      }
      continue;
    }

    if (/^\s*```\s*$/.test(line)) {
      const blockContent = fenceLines.join("\n");
      if (fenceLang === "healthpoints" || fenceLang === "event-btns") {
        healthBlocks.push(`\`\`\`${fenceLang}\n${blockContent.trimEnd()}\n\`\`\``);
      } else if (fenceLang === "consumable") {
        const classified = classifyConsumableBlock(blockContent, currentHeading);
        if (classified.spellSlotBlock) {
          spellSlotBlocks.push(classified.spellSlotBlock);
        }
        if (classified.chargeBlock) {
          chargeBlocks.push(classified.chargeBlock);
        }
      }
      inFence = false;
      fenceLang = "";
      fenceLines = [];
    } else {
      fenceLines.push(line);
    }
  }

  const healthMarkdown = healthBlocks.join("\n\n");
  const spellSlotsMarkdown = spellSlotBlocks.join("\n\n");
  const chargesMarkdown = chargeBlocks.join("\n\n");

  return {
    healthBlocks,
    spellSlotBlocks,
    chargeBlocks,
    healthMarkdown,
    spellSlotsMarkdown,
    chargesMarkdown,
    hasAnyTtrpgBlocks:
      healthBlocks.length > 0 ||
      spellSlotBlocks.length > 0 ||
      chargeBlocks.length > 0,
  };
}
