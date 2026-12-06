/*
 * Small reusable citation mechanism.
 *
 * The liver-bed enhancement prediction is a literature estimate, so its panel
 * carries superscript numbers that resolve against a reference list rendered
 * once. Any panel can cite a reference by id: `citationMarker(id)` returns the
 * numbered marker, and `referenceList()` returns the ordered list to render.
 *
 * Every reference here is a literature estimate with recorded provenance. None
 * is a local validation.
 */

export const CITATION_VERSION = "citations-v1";

/**
 * Ordered reference registry. The order defines the superscript numbers, so a
 * new reference is appended rather than inserted to keep existing numbers stable.
 */
export const REFERENCES = Object.freeze([
  Object.freeze({
    id: "keiding2012",
    short: "Keiding 2012",
    citation: "Keiding S. Bringing physiology into PET of the liver. J Nucl Med 2012;53(3):425-433.",
    source: "J Nucl Med 2012;53(3):425-433. doi 10.2967/jnumed.111.100214 (PMID 22323781).",
    claim: "Liver blood supply is about 25% hepatic artery and about 75% portal vein.",
    provenanceClass: "literature_estimate",
    locallyValidated: false
  }),
  Object.freeze({
    id: "schober2004",
    short: "Schober 2004",
    citation: "Schoeber W, et al. Clinical evaluation of a computer simulated prediction model of contrast enhancement of the liver in spiral CT. Eur J Radiol 2004;51(1):19-26.",
    source: "Eur J Radiol 2004;51(1):19-26. doi 10.1016/s0720-048x(03)00217-1 (PMID 15186880).",
    claim: "Simulated liver enhancement agreed with empiric enhancement (46.62 +/- 4.3 vs 46.32 +/- 11.9 HU, P = 0.48).",
    provenanceClass: "literature_estimate",
    locallyValidated: false
  }),
  Object.freeze({
    id: "sahbaee2016",
    short: "Sahbaee 2016",
    citation: "Sahbaee P, et al. Determination of contrast media administration to achieve a targeted contrast enhancement in CT. J Med Imaging 2016;3(1):013501.",
    source: "J Med Imaging 2016;3(1):013501. doi 10.1117/1.JMI.3.1.013501 (PMID 26835498, PMC4720919), Table 1.",
    claim: "Dual-supply compartmental liver model with hepatic-artery BFR 7.5 mL/s and portal-vein BFR 23.8 mL/s.",
    provenanceClass: "literature_estimate",
    locallyValidated: false
  })
]);

const BY_ID = Object.freeze(Object.fromEntries(REFERENCES.map((reference) => [reference.id, reference])));
const INDEX_BY_ID = Object.freeze(Object.fromEntries(REFERENCES.map((reference, index) => [reference.id, index + 1])));

/** The ordered reference list to render once. */
export function referenceList() { return [...REFERENCES]; }

/** A single reference by id, or null when it is unknown. */
export function getReference(id) { return BY_ID[id] ?? null; }

/** The numbered marker for one reference id, or null when it is unknown. */
export function citationMarker(id, list = REFERENCES) {
  const index = list === REFERENCES ? INDEX_BY_ID[id] : list.findIndex((reference) => reference.id === id) + 1;
  if (!index) return null;
  const reference = list === REFERENCES ? BY_ID[id] : list[index - 1];
  if (!reference) return null;
  return Object.freeze({ id, index, short: reference.short });
}

/** Numbered markers for several reference ids, dropping any unknown id. */
export function citationRefs(ids, list = REFERENCES) {
  return ids.map((id) => citationMarker(id, list)).filter(Boolean);
}

/** Render a marker (or several) as a small superscript. */
export function renderCitationMarker(markers, { group = false } = {}) {
  const list = Array.isArray(markers) ? markers.filter(Boolean) : [markers].filter(Boolean);
  if (list.length === 0) return "";
  const indices = list.map((marker) => marker.index);
  const text = group || indices.length > 1 ? indices.join(",") : String(indices[0]);
  return `<sup class="cite">${text}</sup>`;
}
