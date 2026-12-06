import test from "node:test";
import assert from "node:assert/strict";

// P7 item 1 red-first sentinels: the contrast catalog is expanded beyond the EU
// SmPC main values using the operator-supplied cross-check table. Every cell
// records where it came from; a cell where the operator table disagrees with the
// EU SmPC main value is FLAGGED and the EU value is kept — never silently
// overwritten. Newly added concentrations are exposed, not hidden.
import { CONTRAST_AGENTS } from "../shared/zero-d.mjs";
import {
  CATALOG_CONFLICTS, CELL_PROVENANCE, CONTRAST_CATALOG_VERSION, NEWLY_ADDED_AGENT_IDS, USER_TABLE,
  catalogConflicts, catalogEntries, catalogEntry, catalogSummary
} from "../shared/contrast-catalog.mjs";
import { DICTIONARY, LOCALES } from "../shared/i18n.mjs";

test("P7 catalog: the module is versioned and exposes the operator table", () => {
  assert.match(CONTRAST_CATALOG_VERSION, /^contrast-catalog-v\d+$/);
  assert.ok(Object.keys(USER_TABLE).length >= 15, `expected the full operator table, saw ${Object.keys(USER_TABLE).length} rows`);
});

test("P7 catalog: every operator-table row resolves to a catalog agent", () => {
  for (const [agentId, row] of Object.entries(USER_TABLE)) {
    assert.ok(CONTRAST_AGENTS[agentId], `${agentId} is in the operator table but not in the catalog`);
    assert.ok(Number.isFinite(row.viscosity37), `${agentId}: operator viscosity at 37 C must be a number`);
    assert.ok(Number.isFinite(row.osmolality), `${agentId}: operator osmolality must be a number`);
  }
});

test("P7 catalog: the newly added concentrations are present", () => {
  const added = ["visipaque_270", "isovue_300", "isovue_370", "optiray_300", "optiray_320", "optiray_350", "iomeron_300", "xenetix_300"];
  for (const id of added) assert.ok(CONTRAST_AGENTS[id], `${id} must be added to the catalog`);
  // Iodixanol 270 is the specific addition the operator called out.
  assert.equal(CONTRAST_AGENTS.visipaque_270.iodineMgMl, 270);
  assert.equal(CONTRAST_AGENTS.visipaque_270.genericName, "Iodixanol");
});

test("P7 catalog: the added concentrations are exposed as added, not left for a reader to diff", () => {
  assert.deepEqual([...NEWLY_ADDED_AGENT_IDS], ["visipaque_270", "isovue_300", "isovue_370", "optiray_300", "optiray_320", "optiray_350", "iomeron_300", "xenetix_300"]);
  for (const id of NEWLY_ADDED_AGENT_IDS) {
    assert.equal(catalogEntry(id).newlyAdded, true, `${id} must carry the added-this-round flag`);
  }
  // A pre-existing agent must NOT be flagged as added.
  assert.equal(catalogEntry("ultravist_370").newlyAdded, false, "a pre-existing agent must not be flagged as added");
  assert.equal(catalogSummary().newlyAdded, NEWLY_ADDED_AGENT_IDS.length, "the summary must count the added concentrations");
  // The UI badge string exists in both locales, so the flag is actually renderable.
  for (const locale of LOCALES) assert.ok(DICTIONARY[locale]["catalog.newBadge"].length > 0, `${locale}: the added badge needs copy`);
});

test("P7 catalog: a generic name maps to its brand family", () => {
  const brandOf = (genericName) => CONTRAST_AGENTS[catalogEntries().find((entry) => entry.genericName === genericName).agentId].name;
  assert.match(brandOf("Iopromide"), /Ultravist/);
  assert.match(brandOf("Iohexol"), /Omnipaque/);
  assert.match(brandOf("Iodixanol"), /Visipaque/);
  assert.match(brandOf("Iopamidol"), /Isovue/);
  assert.match(brandOf("Iomeprol"), /Iomeron/);
  assert.match(brandOf("Iobitridol"), /Xenetix/);
  assert.match(brandOf("Ioversol"), /Optiray/);
});

test("P7 catalog: the operator table never silently overwrites an EU SmPC main value", () => {
  for (const [agentId, row] of Object.entries(USER_TABLE)) {
    const agent = CONTRAST_AGENTS[agentId];
    const viscosityDiffers = agent.viscosityMpaS[37] !== row.viscosity37;
    const osmolalityDiffers = agent.osmolalityMosmKg !== row.osmolality;
    if (viscosityDiffers || osmolalityDiffers) {
      const conflict = CATALOG_CONFLICTS.find((entry) => entry.agentId === agentId);
      assert.ok(conflict, `${agentId} disagrees with the operator table but is not in the conflict registry`);
      if (viscosityDiffers) {
        assert.equal(conflict.viscosity37.catalogValue, agent.viscosityMpaS[37], `${agentId}: the catalog value must be the one kept`);
        assert.equal(conflict.viscosity37.operatorValue, row.viscosity37, `${agentId}: the operator value must be recorded`);
      }
      if (osmolalityDiffers) {
        assert.equal(conflict.osmolality.catalogValue, agent.osmolalityMosmKg, `${agentId}: the catalog value must be the one kept`);
        assert.equal(conflict.osmolality.operatorValue, row.osmolality, `${agentId}: the operator value must be recorded`);
      }
    } else {
      assert.equal(CATALOG_CONFLICTS.find((entry) => entry.agentId === agentId), undefined, `${agentId} matches but is flagged as a conflict`);
    }
  }
  // At least the known operator-table / EU-SmPC disagreements must be flagged.
  const flagged = new Set(CATALOG_CONFLICTS.map((entry) => entry.agentId));
  for (const id of ["omnipaque_300", "omnipaque_350", "visipaque_320", "iomeron_400"]) {
    assert.ok(flagged.has(id), `${id} disagrees with the EU SmPC main value and must be flagged`);
  }
});

test("P7 catalog: every populated cell carries a provenance label", () => {
  const allowed = new Set(Object.values(CELL_PROVENANCE));
  for (const entry of catalogEntries()) {
    assert.ok(Object.keys(entry.provenance).length > 0, `${entry.agentId}: no cell provenance recorded`);
    for (const [cell, label] of Object.entries(entry.provenance)) {
      assert.ok(allowed.has(label), `${entry.agentId}.${cell}: unknown provenance label ${label}`);
    }
    // A cell that holds a number must name where the number came from.
    if (Number.isFinite(entry.viscosity37)) assert.ok(entry.provenance.viscosity37, `${entry.agentId}: viscosity 37 C has a value but no provenance`);
    if (Number.isFinite(entry.osmolality)) assert.ok(entry.provenance.osmolality, `${entry.agentId}: osmolality has a value but no provenance`);
    if (Number.isFinite(entry.density37)) assert.ok(entry.provenance.density37, `${entry.agentId}: density 37 C has a value but no provenance`);
  }
});

test("P7 catalog: the runnable flag matches whether density is available at both anchors", () => {
  for (const entry of catalogEntries()) {
    const expected = entry.density20 != null && entry.density37 != null;
    assert.equal(entry.runnable, expected, `${entry.agentId}: runnable flag disagrees with density availability`);
    assert.equal(entry.selectable, expected, `${entry.agentId}: the selectable flag must match the runnable flag`);
  }
  assert.equal(catalogEntry("visipaque_270").runnable, true, "Visipaque 270 has US-FDA density and becomes selectable");
  assert.equal(catalogEntry("iomeron_300").runnable, false, "Iomeron 300 has no density and stays reference-only");
});

test("P7 catalog: the summary counts every entry and every flagged conflict", () => {
  const summary = catalogSummary();
  assert.equal(summary.total, Object.keys(CONTRAST_AGENTS).length, "the summary must cover every catalog agent");
  assert.equal(summary.conflictCount, CATALOG_CONFLICTS.length);
  assert.ok(summary.runnable >= 1 && summary.runnable < summary.total, "some agents are selectable and some are reference-only");
  assert.equal(catalogConflicts().length, CATALOG_CONFLICTS.length);
  assert.equal(catalogEntry("not_an_agent"), null, "an unknown agent resolves to null rather than throwing");
});

test("P7 catalog: the EU SmPC main values for the pre-existing agents are unchanged", () => {
  // The expansion must be additive: the operator table never rewrites the physics catalog.
  assert.equal(CONTRAST_AGENTS.ultravist_300.viscosityMpaS[37], 4.7);
  assert.equal(CONTRAST_AGENTS.ultravist_300.osmolalityMosmKg, 590, "Ultravist 300 keeps the EU SmPC 590 not the operator 586");
  assert.equal(CONTRAST_AGENTS.omnipaque_350.viscosityMpaS[37], 10.6, "Omnipaque 350 keeps the EU SmPC 10.6 not the operator 10.4");
  assert.equal(CONTRAST_AGENTS.visipaque_320.viscosityMpaS[37], 11.4, "Visipaque 320 keeps the EU SmPC 11.4 not the operator 11.8");
  assert.equal(CONTRAST_AGENTS.iomeron_400.viscosityMpaS[37], 12.6, "Iomeron 400 keeps the EU SmPC 12.6 not the operator 13.6");
});
