import test from "node:test";
import assert from "node:assert/strict";
import {
  formatNotebookPinKey,
  normalizeSettings,
  resolveDefaultActiveCampaign,
  resolveDefaultChronicleTarget,
  resolveDefaultNotebookTarget,
} from "../src/data/settings.ts";

const CAMPAIGNS = [
  {
    path: "Campanhas/A/_campanha.md",
    slug: "strahd",
    title: "Curse of Strahd — Era de Ouro",
    role: "player",
    status: "active",
    system: "D&D 5e",
  },
  {
    path: "Campanhas/B/_campanha.md",
    slug: "bastiao",
    title: "O Bastião Submerso",
    role: "gm",
    status: "paused",
    system: "Ordem",
  },
];

const PCS = [
  {
    path: "Campanhas/A/PCs/Cassandra/Cassandra.md",
    title: "Cassandra",
    campaignSlug: "strahd",
    isMine: true,
  },
  {
    path: "Campanhas/B/PCs/Seraphina.md",
    title: "Seraphina",
    campaignSlug: "bastiao",
    isMine: true,
  },
];

test("normalizeSettings preserves pinnedNotebookTarget and pinnedChronicleSlug", () => {
  const s = normalizeSettings({
    lastActiveCampaignSlug: " strahd ",
    pinnedNotebookTarget: " pc:Campanhas/A/PCs/Cassandra/Cassandra.md ",
    pinnedChronicleSlug: " strahd ",
  });
  assert.equal(s.lastActiveCampaignSlug, "strahd");
  assert.equal(
    s.pinnedNotebookTarget,
    "pc:Campanhas/A/PCs/Cassandra/Cassandra.md"
  );
  assert.equal(s.pinnedChronicleSlug, "strahd");
});

test("resolveDefaultActiveCampaign prefers lastActiveCampaignSlug then active status", () => {
  assert.equal(
    resolveDefaultActiveCampaign(CAMPAIGNS, "bastiao")?.slug,
    "bastiao"
  );
  assert.equal(resolveDefaultActiveCampaign(CAMPAIGNS, "missing")?.slug, "strahd");
  assert.equal(resolveDefaultActiveCampaign([], "strahd"), undefined);
});

test("resolveDefaultNotebookTarget follows pinned PC, pinned campaign, shelf opt-out, or active campaign PC", () => {
  const index = { campaigns: CAMPAIGNS, pcs: PCS };

  // Auto-default follows active campaign's `isMine` PC
  assert.deepEqual(
    resolveDefaultNotebookTarget(index, { lastActiveCampaignSlug: "strahd" }),
    {
      pcPath: "Campanhas/A/PCs/Cassandra/Cassandra.md",
      campaignSlug: "strahd",
    }
  );

  // Explicit PC pin overrides active campaign
  assert.deepEqual(
    resolveDefaultNotebookTarget(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedNotebookTarget: formatNotebookPinKey({
        pcPath: "Campanhas/B/PCs/Seraphina.md",
      }),
    }),
    {
      pcPath: "Campanhas/B/PCs/Seraphina.md",
      campaignSlug: "bastiao",
    }
  );

  // Explicit campaign notebook pin
  assert.deepEqual(
    resolveDefaultNotebookTarget(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedNotebookTarget: formatNotebookPinKey({ campaignSlug: "bastiao" }),
    }),
    { campaignSlug: "bastiao" }
  );

  // Explicit shelf opt-out returns undefined (stays on shelf)
  assert.equal(
    resolveDefaultNotebookTarget(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedNotebookTarget: "shelf",
    }),
    undefined
  );
});

test("resolveDefaultChronicleTarget follows pinned slug, shelf opt-out, or active campaign", () => {
  const index = { campaigns: CAMPAIGNS };

  assert.deepEqual(
    resolveDefaultChronicleTarget(index, { lastActiveCampaignSlug: "strahd" }),
    { campaignSlug: "strahd" }
  );
  assert.deepEqual(
    resolveDefaultChronicleTarget(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedChronicleSlug: "bastiao",
    }),
    { campaignSlug: "bastiao" }
  );
  assert.equal(
    resolveDefaultChronicleTarget(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedChronicleSlug: "shelf",
    }),
    undefined
  );
});
