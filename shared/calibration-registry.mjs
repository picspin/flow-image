/*
 * Versioned virtual-HU calibration registry.
 *
 * This registry intentionally distinguishes a literature/vendor-derived estimate
 * from a locally validated phantom calibration. `sourced_literature_estimate`
 * means the value is traceable, NOT that this sandbox has validated it. Every
 * (CT type x energy step) condition needs its own record; any combination
 * without a curated source stays `illustrative_placeholder` and is never filled
 * silently by interpolation or inference.
 *
 * The registry is keyed on `shared/spectrum.mjs` so the condition list has one
 * definition shared with the imaging model.
 */

import { conditionDefinitions, placeholderNoisePenalty, placeholderSlope } from "./spectrum.mjs";

export const CALIBRATION_REGISTRY_VERSION = "cal-registry-v2";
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

const SOURCE_PCCT_40KEV_BJR = Object.freeze({
  citation: "Sartoretti T, et al. Photon-counting detector coronary CT angiography: impact of virtual monoenergetic imaging and iterative reconstruction on image quality. British Journal of Radiology. 2023;96(1143):20220466.",
  doi: "10.1259/bjr.20220466", pmid: "36633005",
  url: "https://pubmed.ncbi.nlm.nih.gov/36633005/",
  conditions: "PCD-CT CCTA phantom and patient study; 40 keV virtual monoenergetic image and QIR reconstruction level. This is a condition-specific literature anchor, not a universal energy/noise formula.",
  reportedNoiseComparison: "The abstract reports a 69% noise increase from 70 keV QIR-4 to 40 keV QIR-off; the body reports 35 HU versus 11 HU as a 68.6% reduction in the reverse direction.",
  reportedQir4Outcome: "40 keV QIR-4 reported CNR 46.1 ± 1.8 and vessel attenuation 1098 ± 14 HU; 40 keV QIR-3 had a slightly higher numerical attenuation mean of 1109 ± 29 HU with no QIR attenuation difference.",
  supportingFourierAssessment: "Kawashima H, et al. Phys Eng Sci Med. 2025;48(1):143-153. PMID 39658761; doi:10.1007/s13246-024-01499-6. The PCD-CT versus dual-source DECT phantom NPS/TTF study reported 25.7–39.9% higher detectability index at 40 keV under stated dose and iodine conditions. PMID 38560586 is unrelated and is not used."
});

const SOURCE_PCCT = Object.freeze({
  citation: "Rajiah PS, et al. High-Pitch Multienergy Coronary CT Angiography in Dual-Source Photon-Counting Detector CT Scanner at Low Iodinated Contrast Dose. Investigative Radiology. 2023;58(9):681-690.",
  doi: "10.1097/RLI.0000000000000961", pmid: "36822655",
  url: "https://pubmed.ncbi.nlm.nih.gov/36822655/",
  vendorSpectralData: "Siemens Healthineers. Photon-counting CT spectral imaging technical documentation, accessed 2026-12-03.",
  vendorUrl: "https://www.siemens-healthineers.com/computed-tomography/photon-counting-ct"
});

/**
 * Curated source values. Key is `<conditionId>`; the energy is the condition's
 * own step. A value may only appear here when a literature or vendor source
 * actually supports that CT-type + energy combination. Everything else is a
 * placeholder by construction.
 */
const CURATED = Object.freeze({
  pcct_cdte_40: Object.freeze({
    source: SOURCE_PCCT_40KEV_BJR, huPerMgIMl: 52, uncertaintyHuPerMgIMl: null, noisePenalty: 1.69,
    note: "40 keV CdTe PCCT noise penalty is a sourced BJR 2023 literature estimate: the reported phantom comparison is 69% more noise at 40 keV QIR-off than 70 keV QIR-4. It is retained as a condition-specific anchor and is not extrapolated to other PCD-CT materials, reconstructions, dose levels, or patient sizes."
  }),
  eid_wide_detector_120: Object.freeze({
    source: SOURCE_EID, huPerMgIMl: 25, uncertaintyHuPerMgIMl: 2.5, noisePenalty: 1.0,
    note: "120 kVp wide-detector EID reference slope, retained for the published CCTA attenuation scale."
  }),
  eid_wide_detector_80: Object.freeze({
    source: SOURCE_EID, huPerMgIMl: 38, uncertaintyHuPerMgIMl: 3.8, noisePenalty: 1.45,
    note: "80 kVp wide-detector EID estimate, based on the reported low-kVp iodine attenuation direction and the 120 kVp reference."
  }),
  eid_dual_source_120: Object.freeze({
    source: SOURCE_EID, huPerMgIMl: 25, uncertaintyHuPerMgIMl: 2.5, noisePenalty: 1.03,
    note: "120 kVp dual-source EID reference slope. Acquisition timing remains a separate discrete factor."
  }),
  eid_dual_source_80: Object.freeze({
    source: SOURCE_EID, huPerMgIMl: 38, uncertaintyHuPerMgIMl: 3.8, noisePenalty: 1.49,
    note: "80 kVp dual-source EID estimate; separate from the wide-detector record because the detector and acquisition chain differ."
  }),
  pcct_cdte_70: Object.freeze({
    source: SOURCE_PCCT, huPerMgIMl: 32, uncertaintyHuPerMgIMl: 3.2, noisePenalty: 1.12,
    note: "70 keV CdTe PCCT virtual-monoenergetic iodine slope estimate. The spectral documentation and clinical PCCT study establish the reconstruction context, not a local phantom measurement."
  })
});

const VERSION = "2026.2";
const DATE = "2026-12-06";

function sourced(condition, curated) {
  const isPcd40KevAnchor = condition.id === "pcct_cdte_40";
  return Object.freeze({
    calibrationId: `cal-${condition.id.replace(/_/g, "-")}-${VERSION}`,
    conditionId: condition.id, version: VERSION, date: DATE,
    status: CALIBRATION_STATUS_SOURCED, provenanceClass: isPcd40KevAnchor ? "literature_estimate" : "vendor_spectral_plus_literature",
    source: curated.source, huPerMgIMl: curated.huPerMgIMl,
    uncertaintyHuPerMgIMl: curated.uncertaintyHuPerMgIMl,
    noisePenalty: curated.noisePenalty, cnrReferenceMin: 8, validated: false,
    note: `${curated.note} Literature/vendor-derived estimate only; local phantom validation is pending.`
  });
}

function placeholder(condition) {
  const slope = placeholderSlope(condition.ctType, condition.tubeVoltage);
  const note = `${condition.spectrum} on ${condition.ctType} has no curated source value in this registry.`;
  return Object.freeze({
    calibrationId: `cal-${condition.id.replace(/_/g, "-")}-${VERSION}`,
    conditionId: condition.id, version: VERSION, date: DATE,
    status: CALIBRATION_STATUS_PLACEHOLDER, provenanceClass: "illustrative_placeholder",
    source: Object.freeze({
      citation: `Illustrative placeholder — ${note}`,
      url: "https://example.invalid/flowline-calibration-placeholder",
      doi: null, pmid: null
    }),
    huPerMgIMl: slope, uncertaintyHuPerMgIMl: null,
    noisePenalty: placeholderNoisePenalty(condition.ctType, condition.tubeVoltage),
    cnrReferenceMin: 8, validated: false,
    note: `Placeholder only — ${note}`
  });
}

export const CALIBRATION_RECORDS = Object.freeze(conditionDefinitions().map((condition) => {
  const curated = CURATED[condition.id];
  return curated ? sourced(condition, curated) : placeholder(condition);
}));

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
  const sourcedCount = CALIBRATION_RECORDS.filter((record) => record.status === CALIBRATION_STATUS_SOURCED).length;
  const placeholderCount = CALIBRATION_RECORDS.filter((record) => record.status === CALIBRATION_STATUS_PLACEHOLDER).length;
  return Object.freeze({
    registryVersion: CALIBRATION_REGISTRY_VERSION, total: CALIBRATION_RECORDS.length,
    sourced: sourcedCount, placeholder: placeholderCount,
    status: placeholderCount ? "partially_sourced" : "fully_sourced"
  });
}
