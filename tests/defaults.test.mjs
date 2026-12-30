import test from "node:test";
import assert from "node:assert/strict";
import {
  formatNotebookPinKey,
  normalizeSettings,
  resolveDefaultActiveCampaign,
  resolveDefaultChronicleTarget,
  resolveDefaultNotebookTarget,
  resolveDefaultSheetPc,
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

test("normalizeSettings preserves pinnedNotebookTarget, pinnedChronicleTarget, and pinnedChronicleSlug", () => {
  const s = normalizeSettings({
    lastActiveCampaignSlug: " strahd ",
    pinnedNotebookTarget: " pc:Campanhas/A/PCs/Cassandra/Cassandra.md ",
    pinnedChronicleTarget: " pc:Campanhas/A/PCs/Cassandra/Cassandra.md ",
    pinnedChronicleSlug: " strahd ",
  });
  assert.equal(s.lastActiveCampaignSlug, "strahd");
  assert.equal(
    s.pinnedNotebookTarget,
    "pc:Campanhas/A/PCs/Cassandra/Cassandra.md"
  );
  assert.equal(
    s.pinnedChronicleTarget,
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

test("resolveDefaultChronicleTarget follows pinnedChronicleTarget (PC or campaign), legacy slug, shelf opt-out, or active campaign", () => {
  const index = { campaigns: CAMPAIGNS, pcs: PCS };

  assert.deepEqual(
    resolveDefaultChronicleTarget(index, { lastActiveCampaignSlug: "strahd" }),
    { campaignSlug: "strahd" }
  );
  assert.deepEqual(
    resolveDefaultChronicleTarget(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedChronicleTarget: formatNotebookPinKey({
        pcPath: "Campanhas/A/PCs/Cassandra/Cassandra.md",
      }),
    }),
    {
      pcPath: "Campanhas/A/PCs/Cassandra/Cassandra.md",
      campaignSlug: "strahd",
    }
  );
  assert.deepEqual(
    resolveDefaultChronicleTarget(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedChronicleTarget: formatNotebookPinKey({ campaignSlug: "bastiao" }),
    }),
    { campaignSlug: "bastiao" }
  );
  assert.equal(
    resolveDefaultChronicleTarget(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedChronicleTarget: "shelf",
      pinnedChronicleSlug: "strahd",
    }),
    undefined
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

test("resolveDefaultSheetPc only selects isMine PCs and follows pin -> active campaign -> alphabetical", () => {
  const pcsWithParty = [
    {
      path: "Campanhas/A/PCs/Colega.md",
      title: "Alaric",
      campaignSlug: "strahd",
      isMine: false,
    },
    ...PCS,
  ];
  const index = { campaigns: CAMPAIGNS, pcs: pcsWithParty };

  // Auto-default selects active campaign's `isMine` PC (ignoring non-mine PCs)
  assert.equal(
    resolveDefaultSheetPc(index, { lastActiveCampaignSlug: "strahd" })?.path,
    "Campanhas/A/PCs/Cassandra/Cassandra.md"
  );

  // Explicit pin overrides active campaign
  assert.equal(
    resolveDefaultSheetPc(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedSheetPcPath: "Campanhas/B/PCs/Seraphina.md",
    })?.path,
    "Campanhas/B/PCs/Seraphina.md"
  );

  // Pin pointing to a non-mine PC is ignored in favor of `isMine`
  assert.equal(
    resolveDefaultSheetPc(index, {
      lastActiveCampaignSlug: "strahd",
      pinnedSheetPcPath: "Campanhas/A/PCs/Colega.md",
    })?.path,
    "Campanhas/A/PCs/Cassandra/Cassandra.md"
  );

  // Returns undefined when there are no `isMine` PCs at all
  assert.equal(
    resolveDefaultSheetPc(
      { campaigns: CAMPAIGNS, pcs: [pcsWithParty[0]] },
      { lastActiveCampaignSlug: "strahd" }
    ),
    undefined
  );

  // normalizeSettings preserves trimmed pinnedSheetPcPath
  const normalized = normalizeSettings({
    pinnedSheetPcPath: " Campanhas/B/PCs/Seraphina.md ",
  });
  assert.equal(normalized.pinnedSheetPcPath, "Campanhas/B/PCs/Seraphina.md");
});
