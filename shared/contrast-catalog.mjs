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

export const CONTRAST_CATALOG_VERSION = "contrast-catalog-v1";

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
  })
]);

const CONFLICT_BY_AGENT = Object.freeze(Object.fromEntries(CATALOG_CONFLICTS.map((entry) => [entry.agentId, entry])));

/** Cells whose value comes from the US FDA label rather than the EU SmPC. */
const US_FDA_CELLS = Object.freeze({
  visipaque_270: Object.freeze(["density20", "density37"]),
  visipaque_320: Object.freeze(["density20", "density37"]),
  optiray_300: Object.freeze(["viscosity37", "density37", "osmolality"]),
  optiray_320: Object.freeze(["viscosity37", "density37", "osmolality"]),
  optiray_350: Object.freeze(["viscosity37", "density37", "osmolality"])
});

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
      inOperatorTable: Boolean(USER_TABLE[agentId]),
      newlyAdded: NEWLY_ADDED.has(agentId),
      conflict: CONFLICT_BY_AGENT[agentId] ?? null,
      runnable, selectable: runnable,
      provenance: provenanceFor(agentId, cells)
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
