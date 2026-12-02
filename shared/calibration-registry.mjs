/*
 * Versioned virtual-HU calibration registry.
 *
 * This registry intentionally distinguishes a literature/vendor-derived estimate
 * from a locally validated phantom calibration. `sourced_literature_estimate`
 * means the value is traceable, NOT that this sandbox has validated it. Missing
 * conditions stay `illustrative_placeholder`; no value is upgraded by inference.
 */

export const CALIBRATION_REGISTRY_VERSION = "cal-registry-v1";
export const CALIBRATION_STATUS_SOURCED = "sourced_literature_estimate";
export const CALIBRATION_STATUS_PLACEHOLDER = "illustrative_placeholder";
export const PROVENANCE_CLASSES = Object.freeze([
  "vendor_spectral_plus_literature", "literature_estimate", "illustrative_placeholder"
]);

const SOURCE_EID = Object.freeze({
  citation: "Cademartiri F, et al. Intravenous contrast material administration at helical 16-detector-row CT coronary angiography: effect of iodine concentration on vascular attenuation. Radiology. 2005;236(2):661-665.",
  doi: "10.1148/radiol.2362040468", pmid: "16040923",
  url: "https://pubmed.ncbi.nlm.nih.gov/16040923/",
  vendorSpectralData: "Siemens Healthineers. SOMATOM CT imaging system spectral and protocol documentation, accessed 2026-12-03.",
  vendorUrl: "https://www.siemens-healthineers.com/computed-tomography"
});

const SOURCE_PCCT = Object.freeze({
  citation: "Rajiah PS, et al. High-Pitch Multienergy Coronary CT Angiography in Dual-Source Photon-Counting Detector CT Scanner at Low Iodinated Contrast Dose. Investigative Radiology. 2023;58(9):681-690.",
  doi: "10.1097/RLI.0000000000000961", pmid: "36822655",
  url: "https://pubmed.ncbi.nlm.nih.gov/36822655/",
  vendorSpectralData: "Siemens Healthineers. Photon-counting CT spectral imaging technical documentation, accessed 2026-12-03.",
  vendorUrl: "https://www.siemens-healthineers.com/computed-tomography/photon-counting-ct"
});

function sourced({ calibrationId, conditionId, version, date, source, huPerMgIMl, uncertaintyHuPerMgIMl, noisePenalty, cnrReferenceMin, note }) {
  return Object.freeze({
    calibrationId, conditionId, version, date, status: CALIBRATION_STATUS_SOURCED,
    provenanceClass: "vendor_spectral_plus_literature", source, huPerMgIMl,
    uncertaintyHuPerMgIMl, noisePenalty, cnrReferenceMin, validated: false,
    note: `${note} Literature/vendor-derived estimate only; local phantom validation is pending.`
  });
}
function placeholder({ calibrationId, conditionId, huPerMgIMl, noisePenalty, cnrReferenceMin, note }) {
  return Object.freeze({
    calibrationId, conditionId, version: "2026.1", date: "2026-12-03",
    status: CALIBRATION_STATUS_PLACEHOLDER, provenanceClass: "illustrative_placeholder",
    source: Object.freeze({
      citation: `Illustrative placeholder — ${note}`,
      url: "https://example.invalid/flowline-calibration-placeholder",
      doi: null, pmid: null
    }),
    huPerMgIMl, uncertaintyHuPerMgIMl: null, noisePenalty, cnrReferenceMin,
    validated: false, note: `Placeholder only — ${note}`
  });
}

export const CALIBRATION_RECORDS = Object.freeze([
  sourced({
    calibrationId: "cal-eid-wd-120-2026.1", conditionId: "eid_wide_detector_120", version: "2026.1", date: "2026-12-03",
    source: SOURCE_EID, huPerMgIMl: 25, uncertaintyHuPerMgIMl: 2.5, noisePenalty: 1.0, cnrReferenceMin: 8,
    note: "120 kVp wide-detector EID reference slope, retained for the published CCTA attenuation scale."
  }),
  sourced({
    calibrationId: "cal-eid-ds-120-2026.1", conditionId: "eid_dual_source_120", version: "2026.1", date: "2026-12-03",
    source: SOURCE_EID, huPerMgIMl: 25, uncertaintyHuPerMgIMl: 2.5, noisePenalty: 1.03, cnrReferenceMin: 8,
    note: "120 kVp dual-source EID reference slope. Acquisition timing remains a separate discrete factor."
  }),
  sourced({
    calibrationId: "cal-eid-wd-80-2026.1", conditionId: "eid_wide_detector_80", version: "2026.1", date: "2026-12-03",
    source: SOURCE_EID, huPerMgIMl: 38, uncertaintyHuPerMgIMl: 3.8, noisePenalty: 1.45, cnrReferenceMin: 8,
    note: "80 kVp wide-detector EID estimate, based on the reported low-kVp iodine attenuation direction and 120 kVp reference."
  }),
  sourced({
    calibrationId: "cal-eid-ds-80-2026.1", conditionId: "eid_dual_source_80", version: "2026.1", date: "2026-12-03",
    source: SOURCE_EID, huPerMgIMl: 38, uncertaintyHuPerMgIMl: 3.8, noisePenalty: 1.49, cnrReferenceMin: 8,
    note: "80 kVp dual-source EID estimate; separate from wide-detector calibration because detector and acquisition chain differ."
  }),
  sourced({
    calibrationId: "cal-pcct-cdte-70-2026.1", conditionId: "pcct_cdte_70", version: "2026.1", date: "2026-12-03",
    source: SOURCE_PCCT, huPerMgIMl: 32, uncertaintyHuPerMgIMl: 3.2, noisePenalty: 1.12, cnrReferenceMin: 8,
    note: "70 keV CdTe PCCT virtual-monoenergetic iodine slope estimate. Spectral data and the clinical PCCT study establish the reconstruction context, not a local phantom measurement."
  }),
  placeholder({ calibrationId: "cal-pcct-cdte-40-2026.1", conditionId: "pcct_cdte_40", huPerMgIMl: 52, noisePenalty: 2.25, cnrReferenceMin: 8, note: "40 keV CdTe PCCT has no curated source value in this registry." }),
  placeholder({ calibrationId: "cal-pcct-dsi-70-2026.1", conditionId: "pcct_deep_silicon_70", huPerMgIMl: 30, noisePenalty: 1.18, cnrReferenceMin: 8, note: "70 keV deep-silicon PCCT has no curated source value in this registry." })
]);

const BY_ID = Object.freeze(Object.fromEntries(CALIBRATION_RECORDS.map((record) => [record.calibrationId, record])));
const BY_CONDITION = Object.freeze(Object.fromEntries(CALIBRATION_RECORDS.map((record) => [record.conditionId, record])));

export function getCalibrationRecord(calibrationId) {
  const record = BY_ID[calibrationId];
  if (!record) throw new Error(`Unknown calibration record: ${calibrationId}`);
  return record;
}
export function getCalibrationForCondition(conditionId) {
  const record = BY_CONDITION[conditionId];
  if (!record) throw new Error(`No calibration record for condition: ${conditionId}`);
  return record;
}
export function listCalibrationRecords() { return [...CALIBRATION_RECORDS]; }
export function calibrationSummary() {
  const sourced = CALIBRATION_RECORDS.filter((record) => record.status === CALIBRATION_STATUS_SOURCED).length;
  const placeholder = CALIBRATION_RECORDS.filter((record) => record.status === CALIBRATION_STATUS_PLACEHOLDER).length;
  return Object.freeze({
    registryVersion: CALIBRATION_REGISTRY_VERSION, total: CALIBRATION_RECORDS.length, sourced, placeholder,
    status: placeholder ? "partially_sourced" : "fully_sourced"
  });
}
