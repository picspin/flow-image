import test from "node:test";
import assert from "node:assert/strict";

// P7 catalog gapfill red-first sentinels. The 2026-12-06 gapfill report filled
// only the cells a manufacturer document actually states, for the 300-400 mg I/mL
// X-ray agents plus the MR agents. These tests pin three rules the round exists
// to enforce:
//
//   1. a cell is filled ONLY from a manufacturer document (EU SmPC primary, FDA
//      label second) — never by interpolation, never by converting specific
//      gravity to density, never by treating 25 C as 20 C;
//   2. a derived osmolarity estimate is a DIFFERENT quantity from a measured
//      osmolality cell and must carry its method and its +/- tolerance, so it is
//      never read as a measured manufacturer value;
//   3. the low-concentration appendix rows are out of scope and stay untouched.
import { CONTRAST_AGENTS } from "../shared/zero-d.mjs";
import {
  CATALOG_DIFFERENCES, CELL_PROVENANCE, DERIVED_OSMOLARITY_ESTIMATES, MR_REFERENCE_AGENTS,
  catalogDifferences, catalogEntry, derivedOsmolarityEstimate, mrReferenceAgents
} from "../shared/contrast-catalog.mjs";

test("P7 gapfill: Isovue 300/370 density lands from the EU Iopamiro SmPC", () => {
  assert.equal(CONTRAST_AGENTS.isovue_300.densityGml[20], 1.335, "Isovue 300 density at 20 C comes from the EU Iopamiro SmPC");
  assert.equal(CONTRAST_AGENTS.isovue_300.densityGml[37], 1.328, "Isovue 300 density at 37 C comes from the EU Iopamiro SmPC");
  assert.equal(CONTRAST_AGENTS.isovue_370.densityGml[20], 1.415);
  assert.equal(CONTRAST_AGENTS.isovue_370.densityGml[37], 1.405);
  // The density is the EU SmPC number, so both cells are EU-primary.
  for (const cell of ["density20", "density37"]) {
    assert.equal(catalogEntry("isovue_300").provenance[cell], CELL_PROVENANCE.EU_SMPC, `isovue_300.${cell} must be EU-primary`);
    assert.equal(catalogEntry("isovue_370").provenance[cell], CELL_PROVENANCE.EU_SMPC, `isovue_370.${cell} must be EU-primary`);
    assert.match(catalogEntry("isovue_300").sources[cell].url, /Iopamiro|IsraelDrugs/i, `isovue_300.${cell} must retain the EU SmPC source URL`);
  }
  // Landing both anchors makes Isovue selectable for the 0D model.
  assert.equal(catalogEntry("isovue_300").runnable, true, "Isovue 300 now has density at both anchors");
  assert.equal(catalogEntry("isovue_370").runnable, true, "Isovue 370 now has density at both anchors");
});

test("P7 gapfill: the US specific gravity stays a labelled substitute, never converted to density", () => {
  // The EU density at 37 C (1.328) and the US specific gravity at 37 C (1.339)
  // are different quantities; the label value is kept beside the density rather
  // than folded into it.
  assert.equal(CONTRAST_AGENTS.isovue_300.specificGravity37, 1.339, "the US specific gravity at 37 C is retained as the labelled substitute input");
  assert.notEqual(CONTRAST_AGENTS.isovue_300.densityGml[37], CONTRAST_AGENTS.isovue_300.specificGravity37, "specific gravity must not be copied into the density cell");
});

test("P7 gapfill: Iomeron 300/350/400 density at 20 C lands as a US-label value", () => {
  assert.equal(CONTRAST_AGENTS.iomeron_300.densityGml[20], 1.334, "Iomeron 300 d20/4 comes from the FDA IOMERVU label");
  assert.equal(CONTRAST_AGENTS.iomeron_350.densityGml[20], 1.390);
  assert.equal(CONTRAST_AGENTS.iomeron_400.densityGml[20], 1.446);
  // The EU Core SPC lists no density, so this is a US-label value by convention,
  // not an EU main value that does not exist.
  for (const id of ["iomeron_300", "iomeron_350", "iomeron_400"]) {
    assert.equal(catalogEntry(id).provenance.density20, CELL_PROVENANCE.US_FDA, `${id}.density20 must be recorded as a US-label value`);
    assert.match(catalogEntry(id).sources.density20.url, /accessdata\.fda\.gov/i, `${id}.density20 must retain the FDA IOMERVU label URL`);
  }
  // Only the 20 C column is published; the 37 C cell stays null and the agent
  // stays reference-only.
  for (const id of ["iomeron_300", "iomeron_350", "iomeron_400"]) {
    assert.equal(CONTRAST_AGENTS[id].densityGml[37], null, `${id} has no stated density at 37 C and must stay null`);
  }
  assert.equal(catalogEntry("iomeron_300").runnable, false, "Iomeron 300 has one density anchor only and stays reference-only");
});

test("P7 gapfill: no density at 37 C is filled without a stated manufacturer method", () => {
  // The gapfill found no 37 C density for these agents in any manufacturer
  // document, so the cells must remain null rather than be interpolated.
  for (const id of ["omnipaque_300", "omnipaque_350", "iomeron_350", "iomeron_400", "xenetix_300", "xenetix_350", "optiray_300", "optiray_320", "optiray_350"]) {
    assert.equal(CONTRAST_AGENTS[id].densityGml[37], null, `${id} density at 37 C must stay null without a stated method`);
  }
  // And the 20 C density of the agents that publish only specific gravity stays
  // null too: a specific gravity is not a density.
  for (const id of ["omnipaque_300", "optiray_300", "optiray_320", "optiray_350"]) {
    assert.equal(CONTRAST_AGENTS[id].densityGml[20], null, `${id} density at 20 C must stay null: only specific gravity is published`);
  }
});

test("P7 gapfill: the low-concentration appendix rows are out of scope and untouched", () => {
  // The scope is the 300-400 X-ray agents plus the MR agents; the appendix
  // concentrations (Iomeron 250 and below, Ultravist 240) must not be added.
  for (const id of ["iomeron_150", "iomeron_200", "iomeron_250", "ultravist_240", "optiray_240", "omnipaque_240", "xenetix_250", "visipaque_270"]) {
    if (id === "visipaque_270") continue; // pre-existing from the earlier round
    assert.equal(CONTRAST_AGENTS[id], undefined, `${id} is an appendix concentration and must not be added by this round`);
  }
});

test("P7 gapfill: the Optiray osmolality switches to EU primary with the US value kept", () => {
  assert.equal(CONTRAST_AGENTS.optiray_300.osmolalityMosmKg, 645, "Optiray 300 takes the EU SmPC osmolality");
  assert.equal(CONTRAST_AGENTS.optiray_320.osmolalityMosmKg, 700);
  assert.equal(CONTRAST_AGENTS.optiray_350.osmolalityMosmKg, 780);
  // EU-primary now, so the provenance label moves off the US label.
  for (const id of ["optiray_300", "optiray_320", "optiray_350"]) {
    assert.equal(catalogEntry(id).provenance.osmolality, CELL_PROVENANCE.EU_SMPC, `${id}.osmolality is EU-primary`);
  }
  // The US values are recorded beside them, never discarded.
  const us = { optiray_300: 651, optiray_320: 702, optiray_350: 792 };
  for (const [id, value] of Object.entries(us)) {
    const conflict = catalogEntry(id).conflict;
    assert.ok(conflict, `${id} must register the EU/US osmolality difference`);
    assert.equal(conflict.osmolality.catalogValue, CONTRAST_AGENTS[id].osmolalityMosmKg, `${id}: the EU value is the one kept`);
    assert.equal(conflict.osmolality.operatorValue, value, `${id}: the US value is recorded`);
  }
});

test("P7 gapfill: Magnevist osmolarity lands as an MR reference cell from the UK SmPC", () => {
  assert.equal(MR_REFERENCE_AGENTS.magnevist.osmolarityMosmPerL, 1440, "Magnevist osmolarity at 37 C comes from the UK SmPC");
  assert.equal(MR_REFERENCE_AGENTS.magnevist.osmolarityTemperatureC, 37);
  assert.match(MR_REFERENCE_AGENTS.magnevist.osmolaritySource, /SmPC/i, "the MR cell must name its source document");
  assert.match(MR_REFERENCE_AGENTS.magnevist.sources.osmolarity37.url, /imedi\.co\.uk/i, "the MR cell must retain the UK SmPC URL");
  assert.equal(mrReferenceAgents().length, 4, "the MR appendix carries four agents");
  for (const agent of mrReferenceAgents()) {
    assert.ok(agent.genericName && agent.brand, "every MR reference row names its generic and brand");
    assert.ok(agent.osmolaritySource || agent.osmolarityMosmPerL == null, `${agent.agentId}: a measured osmolarity must name its source`);
  }
});

test("P7 gapfill: derived osmolarity estimates are marked derived with method and tolerance", () => {
  for (const id of ["isovue_300", "isovue_370"]) {
    const estimate = DERIVED_OSMOLARITY_ESTIMATES[id];
    assert.ok(estimate, `${id} needs a derived osmolarity estimate`);
    assert.equal(estimate.derived, true, `${id} must be flagged as derived`);
    assert.ok(estimate.tolerancePct > 0, `${id} must carry its tolerance`);
    assert.ok(estimate.method && estimate.method.length > 10, `${id} must state the method used`);
  }
  assert.equal(DERIVED_OSMOLARITY_ESTIMATES.isovue_300.value, 440);
  assert.equal(DERIVED_OSMOLARITY_ESTIMATES.isovue_370.value, 516);
  assert.equal(DERIVED_OSMOLARITY_ESTIMATES.dotarem.value, 1077);
  assert.equal(DERIVED_OSMOLARITY_ESTIMATES.dotarem.tolerancePct, 5);
  // The derived quantity is NOT the measured osmolality cell: 616 mOsm/kg is a
  // different measurement from ~440 mOsm/L, and neither may be swapped for the
  // other.
  assert.equal(CONTRAST_AGENTS.isovue_300.osmolalityMosmKg, 616, "the measured osmolality cell is unchanged by the estimate");
  assert.notEqual(DERIVED_OSMOLARITY_ESTIMATES.isovue_300.value, CONTRAST_AGENTS.isovue_300.osmolalityMosmKg);
  assert.equal(derivedOsmolarityEstimate("isovue_300").derived, true);
  assert.equal(derivedOsmolarityEstimate("ultravist_300"), null, "an agent with no stated method has no derived estimate");
  // The estimate is exposed on the catalog entry so a reader sees it beside the
  // measured cell rather than having to know the registry exists.
  assert.equal(catalogEntry("isovue_370").derivedOsmolarity.value, 516);
  assert.equal(catalogEntry("ultravist_300").derivedOsmolarity, null);
});

test("P7 gapfill: D9 and D10 are registered as documentary differences", () => {
  const ids = CATALOG_DIFFERENCES.map((entry) => entry.id);
  assert.deepEqual(ids.sort(), ["D10", "D9"], "the two new differences must be registered");
  const d9 = CATALOG_DIFFERENCES.find((entry) => entry.id === "D9");
  assert.equal(d9.agentId, "isovue_300");
  assert.match(d9.content, /1\.328/);
  assert.match(d9.content, /1\.339/);
  const d10 = CATALOG_DIFFERENCES.find((entry) => entry.id === "D10");
  assert.match(d10.content, /25\s*°?C/i, "D10 records the 25 C viscosity mislabelled as 20 C");
  assert.match(d10.content, /Optiray/i);
  assert.equal(catalogDifferences().length, CATALOG_DIFFERENCES.length);
  // A documentary difference is NOT an operator-table conflict; keeping them in
  // separate registries is what stops a matched agent being flagged as one.
  for (const entry of catalogDifferences()) assert.ok(entry.handling && entry.handling.length > 0, `${entry.id} must state how it is handled`);
});
