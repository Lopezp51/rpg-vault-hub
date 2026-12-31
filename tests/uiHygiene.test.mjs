import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.resolve(__dirname, "..", "src", "ui");

const CONTAINER_ARIA_LABEL_RE =
  /<(div|aside|nav|section|article|main|header|ul|form)\b[^>]*\baria-label\s*=/g;

/**
 * Obsidian automatically renders a floating black hover tooltip for ANY element
 * carrying an `aria-label` attribute. Landmark/container elements (`div`, `aside`,
 * `nav`, `section`, `article`, etc.) MUST use `aria-labelledby` (or omit it) so
 * hovering inside modals, sidebars, or tab strips never spawns phantom tooltips.
 */
test("UI container elements never use aria-label (prevents Obsidian phantom hover tooltips)", () => {
  const files = fs
    .readdirSync(UI_DIR)
    .filter((f) => f.endsWith(".tsx"))
    .sort();

  const violations = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(UI_DIR, file), "utf8");
    // Strip single-line and block comments so explanatory comments don't trigger false positives
    const withoutComments = raw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\r\n]*/g, "");

    let match;
    while ((match = CONTAINER_ARIA_LABEL_RE.exec(withoutComments)) !== null) {
      const line = withoutComments.slice(0, match.index).split("\n").length;
      violations.push(`${file}:${line} -> ${match[0].replace(/\s+/g, " ")}`);
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Container aria-label triggers Obsidian hover tooltips. Use aria-labelledby instead:\n${violations.join("\n")}`
  );
});
