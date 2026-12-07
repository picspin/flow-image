/*
 * P7 contrast catalog provenance layer.
 *
 * The physics catalog in `shared/zero-d.mjs` carries EU SmPC main values and
 * preserves unverified cells as null. This module adds the operator-supplied
 * cross-check table (viscosity at 37 C and osmolality per concentration) on top
 * of it, WITHOUT rewriting the physics catalog:
 *
 *   - every populated cell is labeled with where its number came from;
 *   - a cell where the operator table disagrees with the EU SmPC main value is
 *     FLAGGED in the conflict registry and the EU value is the one kept;
 *   - a cell the operator table adds that the catalog lacked is recorded as
 *     coming from the operator table, never from a phantom EU source.
 *
 * Nothing here is a locally measured value. The EU SmPC / FDA / operator-table
 * labels describe the DOCUMENT a number was read from, not a validation.
 */

import { CONTRAST_AGENTS } from "./zero-d.mjs";

export const CONTRAST_CATALOG_VERSION = "contrast-catalog-v2";

/** Where a catalog cell's number was read from. */
export const CELL_PROVENANCE = Object.freeze({
  EU_SMPC: "eu_smpc",
  US_FDA: "us_fda",
  OPERATOR_TABLE: "operator_table",
  UNVERIFIED: "unverified"
});

/**
 * The operator-supplied cross-check table: viscosity at 37 C (mPa s) and
 * osmolality (mOsm/kg H2O) per concentration, plus the generic-to-brand mapping
 * the operator gave. Keyed by the catalog's agent id.
 */
export const USER_TABLE = Object.freeze({
  ultravist_300: Object.freeze({ genericName: "Iopromide", brand: "Ultravist", viscosity37: 4.7, osmolality: 586 }),
  ultravist_370: Object.freeze({ genericName: "Iopromide", brand: "Ultravist", viscosity37: 10.0, osmolality: 770 }),
  omnipaque_300: Object.freeze({ genericName: "Iohexol", brand: "Omnipaque", viscosity37: 6.3, osmolality: 672 }),
  omnipaque_350: Object.freeze({ genericName: "Iohexol", brand: "Omnipaque", viscosity37: 10.4, osmolality: 844 }),
  visipaque_270: Object.freeze({ genericName: "Iodixanol", brand: "Visipaque", viscosity37: 6.3, osmolality: 290 }),
  visipaque_320: Object.freeze({ genericName: "Iodixanol", brand: "Visipaque", viscosity37: 11.8, osmolality: 290 }),
  isovue_300: Object.freeze({ genericName: "Iopamidol", brand: "Isovue", viscosity37: 4.7, osmolality: 616 }),
  isovue_370: Object.freeze({ genericName: "Iopamidol", brand: "Isovue", viscosity37: 9.4, osmolality: 796 }),
  iomeron_300: Object.freeze({ genericName: "Iomeprol", brand: "Iomeron", viscosity37: 4.7, osmolality: 600 }),
  iomeron_400: Object.freeze({ genericName: "Iomeprol", brand: "Iomeron", viscosity37: 13.6, osmolality: 900 }),
  xenetix_300: Object.freeze({ genericName: "Iobitridol", brand: "Xenetix", viscosity37: 6, osmolality: 695 }),
  xenetix_350: Object.freeze({ genericName: "Iobitridol", brand: "Xenetix", viscosity37: 10, osmolality: 915 }),
  optiray_300: Object.freeze({ genericName: "Ioversol", brand: "Optiray", viscosity37: 5.5, osmolality: 651 }),
  optiray_320: Object.freeze({ genericName: "Ioversol", brand: "Optiray", viscosity37: 5.8, osmolality: 702 }),
  optiray_350: Object.freeze({ genericName: "Ioversol", brand: "Optiray", viscosity37: 9, osmolality: 792 })
});

/**
 * Concentrations added to the physics catalog in this round from the operator
 * table. They are exposed in the UI with an explicit "added this round" badge so
 * a reader can tell an added concentration from a pre-existing one rather than
 * having to diff the catalog by hand.
 */
export const NEWLY_ADDED_AGENT_IDS = Object.freeze([
  "visipaque_270", "isovue_300", "isovue_370",
  "optiray_300", "optiray_320", "optiray_350",
  "iomeron_300", "xenetix_300"
]);

const NEWLY_ADDED = new Set(NEWLY_ADDED_AGENT_IDS);

/**
 * Source receipt for every filled cell added by the 2026-12-06 gapfill. The
 * existing catalog values predate this receipt; all newly filled values link to
 * their exact manufacturer document and table/section, so provenance answers
 * both *which regulatory source* and *where in it*.
 */
const GAPFILL_CELL_SOURCES = Object.freeze({
  isovue_300: Object.freeze({
    density20: Object.freeze({ source: "EU Iopamiro SmPC", section: "§3 pharmaceutical form, density at 20 C", url: "https://mohpublic.z6.web.core.windows.net/IsraelDrugs/Rishum01_8_175282023.pdf" }),
    density37: Object.freeze({ source: "EU Iopamiro SmPC", section: "§3 pharmaceutical form, density at 37 C", url: "https://mohpublic.z6.web.core.windows.net/IsraelDrugs/Rishum01_8_175282023.pdf" })
  }),
  isovue_370: Object.freeze({
    density20: Object.freeze({ source: "EU Iopamiro SmPC", section: "§3 pharmaceutical form, density at 20 C", url: "https://mohpublic.z6.web.core.windows.net/IsraelDrugs/Rishum01_8_175282023.pdf" }),
    density37: Object.freeze({ source: "EU Iopamiro SmPC", section: "§3 pharmaceutical form, density at 37 C", url: "https://mohpublic.z6.web.core.windows.net/IsraelDrugs/Rishum01_8_175282023.pdf" })
  }),
  iomeron_300: Object.freeze({
    density20: Object.freeze({ source: "US FDA IOMERVU label", section: "§11 Table 6, d20/4", url: "https://www.accessdata.fda.gov/drugsatfda_docs/label/2024/216017s000,216017s000lbl.pdf" })
  }),
  iomeron_350: Object.freeze({
    density20: Object.freeze({ source: "US FDA IOMERVU label", section: "§11 Table 6, d20/4", url: "https://www.accessdata.fda.gov/drugsatfda_docs/label/2024/216017s000,216017s000lbl.pdf" })
  }),
  iomeron_400: Object.freeze({
    density20: Object.freeze({ source: "US FDA IOMERVU label", section: "§11 Table 6, d20/4", url: "https://www.accessdata.fda.gov/drugsatfda_docs/label/2024/216017s000,216017s000lbl.pdf" })
  })
});

function sourcesFor(agentId, cells) {
  const receipts = GAPFILL_CELL_SOURCES[agentId] ?? {};
  return Object.freeze(Object.fromEntries(cells.filter((cell) => receipts[cell]).map((cell) => [cell, receipts[cell]])));
}

/** Cells where the operator table disagrees with the EU SmPC main value kept in
 * the physics catalog. The catalog value is NEVER overwritten; both numbers are
 * recorded so the disagreement stays auditable.
 */
export const CATALOG_CONFLICTS = Object.freeze([
  Object.freeze({
    agentId: "ultravist_300", cell: "osmolality",
    osmolality: Object.freeze({ catalogValue: 590, operatorValue: 586, catalogSource: "EU SmPC" }),
    note: "Viscosity at 37 C agrees; the operator table gives a slightly lower osmolality."
  }),
  Object.freeze({
    agentId: "omnipaque_300", cell: "viscosity37,osmolality",
    viscosity37: Object.freeze({ catalogValue: 6.1, operatorValue: 6.3, catalogSource: "EU SmPC" }),
    osmolality: Object.freeze({ catalogValue: 640, operatorValue: 672, catalogSource: "EU SmPC" }),
    note: "Both cells differ; the operator values sit between the EU SmPC and the US FDA figures."
  }),
  Object.freeze({
    agentId: "omnipaque_350", cell: "viscosity37,osmolality",
    viscosity37: Object.freeze({ catalogValue: 10.6, operatorValue: 10.4, catalogSource: "EU SmPC" }),
    osmolality: Object.freeze({ catalogValue: 780, operatorValue: 844, catalogSource: "EU SmPC" }),
    note: "The operator osmolality matches the US FDA figure rather than the EU SmPC one."
  }),
  Object.freeze({
    agentId: "visipaque_270", cell: "viscosity37",
    viscosity37: Object.freeze({ catalogValue: 5.8, operatorValue: 6.3, catalogSource: "EU SmPC" }),
    note: "The operator value matches the US FDA figure; the EU SmPC main value is kept."
  }),
  Object.freeze({
    agentId: "visipaque_320", cell: "viscosity37",
    viscosity37: Object.freeze({ catalogValue: 11.4, operatorValue: 11.8, catalogSource: "EU SmPC" }),
    note: "The operator value matches the US FDA figure; the EU SmPC main value is kept."
  }),
  Object.freeze({
    agentId: "iomeron_300", cell: "viscosity37,osmolality",
    viscosity37: Object.freeze({ catalogValue: 4.5, operatorValue: 4.7, catalogSource: "EU SmPC (mean +/- 95% CI)" }),
    osmolality: Object.freeze({ catalogValue: 521, operatorValue: 600, catalogSource: "EU SmPC (mean +/- 95% CI)" }),
    note: "The SmPC publishes mean +/- 95% CI; the operator table gives a higher central value."
  }),
  Object.freeze({
    agentId: "iomeron_400", cell: "viscosity37,osmolality",
    viscosity37: Object.freeze({ catalogValue: 12.6, operatorValue: 13.6, catalogSource: "EU SmPC (mean +/- 95% CI)" }),
    osmolality: Object.freeze({ catalogValue: 726, operatorValue: 900, catalogSource: "EU SmPC (mean +/- 95% CI)" }),
    note: "The operator table's osmolality is well above the SmPC value; the SmPC value is kept."
  }),
  // The 2026-12-06 gapfill switched Optiray osmolality to the EU SmPC (primary)
  // with the US label figure recorded here; the operator table still carries the
  // US figures.
  Object.freeze({
    agentId: "optiray_300", cell: "osmolality",
    osmolality: Object.freeze({ catalogValue: 645, operatorValue: 651, catalogSource: "EU SmPC" }),
    note: "EU SmPC osmolality is the main value; the US label figure is kept beside it."
  }),
  Object.freeze({
    agentId: "optiray_320", cell: "osmolality",
    osmolality: Object.freeze({ catalogValue: 700, operatorValue: 702, catalogSource: "EU SmPC" }),
    note: "EU SmPC osmolality is the main value; the US label figure is kept beside it."
  }),
  Object.freeze({
    agentId: "optiray_350", cell: "osmolality",
    osmolality: Object.freeze({ catalogValue: 780, operatorValue: 792, catalogSource: "EU SmPC" }),
    note: "EU SmPC osmolality is the main value; the US label figure is kept beside it."
  })
]);

const CONFLICT_BY_AGENT = Object.freeze(Object.fromEntries(CATALOG_CONFLICTS.map((entry) => [entry.agentId, entry])));

/** Cells whose value comes from the US FDA label rather than the EU SmPC. */
const US_FDA_CELLS = Object.freeze({
  visipaque_270: Object.freeze(["density20", "density37"]),
  visipaque_320: Object.freeze(["density20", "density37"]),
  iomeron_300: Object.freeze(["density20"]),
  iomeron_350: Object.freeze(["density20"]),
  iomeron_400: Object.freeze(["density20"]),
  optiray_300: Object.freeze(["viscosity37", "density37"]),
  optiray_320: Object.freeze(["viscosity37", "density37"]),
  optiray_350: Object.freeze(["viscosity37", "density37"])
});

/**
 * The 2026-12-06 gapfill round. The report filled ONLY the cells a manufacturer
 * document actually states, for the 300-400 mg I/mL X-ray agents and the MR
 * agents. Cells with no stated manufacturer value stay null: no interpolation,
 * no specific-gravity-to-density conversion, and no 25 C value used as 20 C.
 */

/**
 * MR contrast agents. MR is not part of the v1 four-compartment 0D model (it has
 * no iodine load), so these are carried as a reference table rather than as
 * runnable `CONTRAST_AGENTS`: a measured osmolarity is recorded with the document
 * it was read from, and a cell no document states stays null.
 */
export const MR_REFERENCE_AGENTS = Object.freeze({
  gadobutrol: Object.freeze({
    agentId: "gadobutrol", genericName: "Gadobutrol", brand: "Gadovist / Gadavist", manufacturer: "Bayer",
    concentration: "1.0 mmol/mL", viscosity37: 4.96, osmolalityMosmKg: 1603, osmolarityMosmPerL: 1117,
    osmolarityTemperatureC: 37, osmolaritySource: "EU SmPC physical-chemical table",
    sources: Object.freeze({ osmolarity37: Object.freeze({ source: "EU Gadovist SmPC", section: "§3 physical-chemical table", url: "https://www.medicines.org.uk/emc/product/2876/smpc" }) }),
    note: "The SmPC lists no viscosity at 20 C."
  }),
  gadoterate: Object.freeze({
    agentId: "gadoterate", genericName: "Gadoterate", brand: "Dotarem", manufacturer: "Guerbet",
    concentration: "0.5 mmol/mL", viscosity37: 2.4, osmolalityMosmKg: 1350, osmolarityMosmPerL: null,
    osmolarityTemperatureC: null, osmolaritySource: null, sources: Object.freeze({}),
    note: "No manufacturer document states an osmolarity; the appendix estimate is a derived value, not this cell."
  }),
  magnevist: Object.freeze({
    agentId: "magnevist", genericName: "Gadopentetate", brand: "Magnevist", manufacturer: "Bayer",
    concentration: "0.5 mmol/mL", viscosity37: 2.9, osmolalityMosmKg: 1960, osmolarityMosmPerL: 1440,
    osmolarityTemperatureC: 37, osmolaritySource: "UK SmPC physical-chemical table",
    sources: Object.freeze({ osmolarity37: Object.freeze({ source: "UK Magnevist SmPC", section: "§3 physical-chemical table", url: "https://imedi.co.uk/magnevist-injection?doc=2" }) }),
    note: "The same SmPC table gives density 1.210 at 20 C and 1.195 at 37 C; the 37 C figure is a different temperature point from the 25 C density already recorded."
  }),
  gadoxetate: Object.freeze({
    agentId: "gadoxetate", genericName: "Gadoxetate", brand: "Primovist / Eovist", manufacturer: "Bayer",
    concentration: "0.25 mmol/mL", viscosity37: 1.19, osmolalityMosmKg: 688, osmolarityMosmPerL: null,
    osmolarityTemperatureC: null, osmolaritySource: null, sources: Object.freeze({}),
    note: "Both the EU SmPC and the US label list osmolality only."
  })
});

/** The MR reference table as an array, in a stable order. */
export function mrReferenceAgents() { return Object.values(MR_REFERENCE_AGENTS); }

/**
 * Derived osmolarity estimates. A manufacturer publishes osmolality (mOsm/kg
 * H2O); osmolarity (mOsm/L) is a DIFFERENT quantity, and the report gives a
 * validated method for converting it:
 *
 *   osmolarity (mOsm/L) ~ osmolality (mOsm/kg) x water kg per litre of solution
 *   water kg/L ~ (density at 37 C x 1000 - solute mg/mL) / 1000
 *
 * The method underestimates two known manufacturer osmolarities by 2.6-4.0%, so
 * every estimate carries +/-5%. These are ESTIMATES for order-of-magnitude use in
 * the 0D model and are NEVER written into an osmolality cell. The SmPC's atm
 * column must not be converted with the van't Hoff relation: pi/RT yields
 * osmolality, not osmolarity.
 */
export const DERIVED_OSMOLARITY_ESTIMATES = Object.freeze({
  isovue_300: Object.freeze({
    agentId: "isovue_300", value: 440, tolerancePct: 5, derived: true,
    method: "osmolality 616 mOsm/kg x water fraction from density 1.328 at 37 C (solute 612 mg/mL)",
    source: "Appendix A derived estimate (2026-12-06 gapfill report)"
  }),
  isovue_370: Object.freeze({
    agentId: "isovue_370", value: 516, tolerancePct: 5, derived: true,
    method: "osmolality 796 mOsm/kg x water fraction from density 1.405 at 37 C (solute 755 mg/mL)",
    source: "Appendix A derived estimate (2026-12-06 gapfill report)"
  }),
  dotarem: Object.freeze({
    agentId: "dotarem", value: 1077, tolerancePct: 5, derived: true,
    method: "osmolality 1350 mOsm/kg x water fraction from density 1.1753 at 20 C (solute 376.9 mg/mL)",
    source: "Appendix A derived estimate (2026-12-06 gapfill report)"
  })
});

/** One derived osmolarity estimate, or null when no stated method covers the agent. */
export function derivedOsmolarityEstimate(agentId) { return DERIVED_OSMOLARITY_ESTIMATES[agentId] ?? null; }

/**
 * Documentary differences (EU vs US label, or a mislabelled secondary source).
 * These are distinct from CATALOG_CONFLICTS: a conflict is an operator-table row
 * disagreeing with the EU main value, whereas a difference is two manufacturer
 * documents disagreeing with each other. Both numbers are recorded and neither
 * registry resolves the disagreement.
 */
export const CATALOG_DIFFERENCES = Object.freeze([
  Object.freeze({
    id: "D9", agentId: "isovue_300", cell: "density37",
    content: "EU density at 37 C 1.328 g/mL vs US specific gravity at 37 C 1.339",
    handling: "Both are recorded; specific gravity is not converted to density, and the EU density stays the main value."
  }),
  Object.freeze({
    id: "D10", agentId: "optiray_320", cell: "viscosity20",
    content: "Guerbet brochure 'OptiRAY - Optimized Safety' (2018, p.4) labels Optiray 320 = 9.9 and 350 = 14.3 as viscosity at 20 C, but these are the SmPC/FDA values at 25 C",
    handling: "The brochure must not be used to fill a 20 C viscosity; the 20 C cells stay null and the 25 C values stay in the notes."
  })
]);

/** The documentary-difference registry. */
export function catalogDifferences() { return [...CATALOG_DIFFERENCES]; }

function provenanceFor(agentId, cells) {
  const usFda = new Set(US_FDA_CELLS[agentId] ?? []);
  const provenance = {};
  for (const cell of cells) provenance[cell] = usFda.has(cell) ? CELL_PROVENANCE.US_FDA : CELL_PROVENANCE.EU_SMPC;
  return Object.freeze(provenance);
}

/** One normalized entry per catalog agent, with provenance and selectability. */
export function catalogEntries(agents) {
  const source = agents ?? CONTRAST_AGENTS;
  return Object.freeze(Object.entries(source).map(([agentId, agent]) => {
    const cells = [];
    if (agent.viscosityMpaS[20] != null) cells.push("viscosity20");
    if (agent.viscosityMpaS[37] != null) cells.push("viscosity37");
    if (agent.densityGml[20] != null) cells.push("density20");
    if (agent.densityGml[37] != null) cells.push("density37");
    if (agent.osmolalityMosmKg != null) cells.push("osmolality");
    const runnable = agent.densityGml[20] != null && agent.densityGml[37] != null;
    return Object.freeze({
      agentId, name: agent.name, genericName: agent.genericName, manufacturer: agent.manufacturer,
      region: agent.region, iodineMgMl: agent.iodineMgMl, sourceStatus: agent.sourceStatus,
      viscosity20: agent.viscosityMpaS[20] ?? null,
      viscosity37: agent.viscosityMpaS[37] ?? null,
      density20: agent.densityGml[20] ?? null,
      density37: agent.densityGml[37] ?? null,
      osmolality: agent.osmolalityMosmKg ?? null,
      derivedOsmolarity: DERIVED_OSMOLARITY_ESTIMATES[agentId] ?? null,
      specificGravity37: agent.specificGravity37 ?? null,
      inOperatorTable: Boolean(USER_TABLE[agentId]),
      newlyAdded: NEWLY_ADDED.has(agentId),
      conflict: CONFLICT_BY_AGENT[agentId] ?? null,
      runnable, selectable: runnable,
      provenance: provenanceFor(agentId, cells),
      sources: sourcesFor(agentId, cells)
    });
  }));
}

/** One catalog entry, or null when the id is unknown. */
export function catalogEntry(agentId, agents) {
  return catalogEntries(agents).find((entry) => entry.agentId === agentId) ?? null;
}

/** The full conflict registry. */
export function catalogConflicts() { return [...CATALOG_CONFLICTS]; }

export function catalogSummary(agents) {
  const entries = catalogEntries(agents);
  const runnable = entries.filter((entry) => entry.runnable).length;
  const provenanceCounts = {};
  for (const entry of entries) for (const label of Object.values(entry.provenance)) provenanceCounts[label] = (provenanceCounts[label] ?? 0) + 1;
  return Object.freeze({
    version: CONTRAST_CATALOG_VERSION,
    total: entries.length,
    runnable,
    referenceOnly: entries.length - runnable,
    inOperatorTable: entries.filter((entry) => entry.inOperatorTable).length,
    newlyAdded: entries.filter((entry) => entry.newlyAdded).length,
    conflictCount: CATALOG_CONFLICTS.length,
    provenanceCounts: Object.freeze(provenanceCounts)
  });
}
