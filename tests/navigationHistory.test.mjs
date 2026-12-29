import test from "node:test";
import assert from "node:assert/strict";
import {
  areHubRoutesEqual,
  canGoBack,
  canGoForward,
  createHistory,
  currentEntry,
  goBack,
  goForward,
  INITIAL_HUB_ROUTE,
  pushHistory,
  replaceCurrentEntry,
} from "../src/data/navigationHistory.ts";

test("createHistory initializes stack with single entry and disabled back/forward", () => {
  const h = createHistory(INITIAL_HUB_ROUTE);
  assert.deepEqual(currentEntry(h), INITIAL_HUB_ROUTE);
  assert.equal(canGoBack(h), false);
  assert.equal(canGoForward(h), false);

  const backRes = goBack(h);
  assert.equal(backRes.changed, false);
  assert.deepEqual(backRes.entry, INITIAL_HUB_ROUTE);

  const fwdRes = goForward(h);
  assert.equal(fwdRes.changed, false);
  assert.deepEqual(fwdRes.entry, INITIAL_HUB_ROUTE);
});

test("pushHistory deduplicates consecutive equal HubRoutes and truncates forward stack", () => {
  let h = createHistory(INITIAL_HUB_ROUTE);

  // Pushing identical initial route is a no-op
  h = pushHistory(h, { mode: "hub", kind: "global", globalTab: "storefront" }, areHubRoutesEqual);
  assert.equal(h.entries.length, 1);

  const notebooksShelf = { mode: "notebooks", kind: "shelf" };
  const notebookCover = {
    mode: "notebooks",
    kind: "book",
    campaignSlug: "cinzas-de-valoria",
    pageAnchor: "grimoire:cover",
  };
  const notebookToc = {
    mode: "notebooks",
    kind: "book",
    campaignSlug: "cinzas-de-valoria",
    pageAnchor: "grimoire:toc:0",
  };

  h = pushHistory(h, notebooksShelf, areHubRoutesEqual);
  h = pushHistory(h, notebookCover, areHubRoutesEqual);
  h = pushHistory(h, notebookToc, areHubRoutesEqual);
  assert.equal(h.entries.length, 4);
  assert.equal(canGoBack(h), true);
  assert.equal(canGoForward(h), false);

  // Step back twice: toc -> cover -> shelf
  let step = goBack(h);
  assert.equal(step.changed, true);
  assert.deepEqual(step.entry, notebookCover);
  h = step.history;

  step = goBack(h);
  assert.equal(step.changed, true);
  assert.deepEqual(step.entry, notebooksShelf);
  h = step.history;
  assert.equal(canGoForward(h), true);

  // Push a new branch (chronicle shelf) -> forward stack (cover, toc) must be truncated
  const chronicleShelf = { mode: "chronicle", kind: "shelf" };
  h = pushHistory(h, chronicleShelf, areHubRoutesEqual);
  assert.equal(canGoForward(h), false);
  assert.equal(h.entries.length, 3);
  assert.deepEqual(currentEntry(h), chronicleShelf);

  // Go back -> notebooksShelf, forward -> chronicleShelf
  step = goBack(h);
  assert.deepEqual(step.entry, notebooksShelf);
  step = goForward(step.history);
  assert.deepEqual(step.entry, chronicleShelf);
});

test("pushHistory respects maxSize cap and drops oldest entries", () => {
  let h = createHistory("p0", 3);
  h = pushHistory(h, "p1");
  h = pushHistory(h, "p2");
  h = pushHistory(h, "p3");

  assert.deepEqual(h.entries, ["p1", "p2", "p3"]);
  assert.equal(h.index, 2);
  assert.equal(currentEntry(h), "p3");
});

test("replaceCurrentEntry updates current cursor without altering back/forward entries", () => {
  let h = createHistory("a");
  h = pushHistory(h, "b");
  h = pushHistory(h, "c");
  h = goBack(h).history; // cursor at "b"

  h = replaceCurrentEntry(h, "b-reanchored");
  assert.equal(currentEntry(h), "b-reanchored");
  assert.equal(canGoBack(h), true);
  assert.equal(canGoForward(h), true);
  assert.equal(goBack(h).entry, "a");
  assert.equal(goForward(h).entry, "c");
});

test("areHubRoutesEqual distinguishes campaign tabs, entity paths, and book anchors", () => {
  const c1 = {
    mode: "hub",
    kind: "campaign",
    campaignSlug: "valoria",
    campaignTab: "book",
  };
  const c2 = {
    mode: "hub",
    kind: "campaign",
    campaignSlug: "valoria",
    campaignTab: "npcs",
  };
  const c3 = {
    mode: "hub",
    kind: "campaign",
    campaignSlug: "valoria",
    campaignTab: "npcs",
    entityPath: "Campanhas/Valoria/NPCs/Kaelen.md",
  };
  assert.equal(areHubRoutesEqual(c1, c2), false);
  assert.equal(areHubRoutesEqual(c2, c3), false);
  assert.equal(areHubRoutesEqual(c3, { ...c3 }), true);

  const charShelf = {
    mode: "notebooks",
    kind: "shelf",
    shelfTab: "characters",
  };
  const defaultShelf = {
    mode: "notebooks",
    kind: "shelf",
  };
  const campShelf = {
    mode: "notebooks",
    kind: "shelf",
    shelfTab: "campaigns",
  };
  assert.equal(areHubRoutesEqual(charShelf, defaultShelf), true);
  assert.equal(areHubRoutesEqual(charShelf, campShelf), false);

  const charBook1 = {
    mode: "notebooks",
    kind: "book",
    pcPath: "Campanhas/Valoria/PCs/Seraphina/Seraphina Solis.md",
    pageAnchor: "grimoire:cover",
  };
  const charBook2 = {
    mode: "notebooks",
    kind: "book",
    pcPath: "Campanhas/Valoria/PCs/Bram/Bram.md",
    pageAnchor: "grimoire:cover",
  };
  assert.equal(areHubRoutesEqual(charBook1, charBook2), false);
  assert.equal(areHubRoutesEqual(charBook1, { ...charBook1 }), true);
});
