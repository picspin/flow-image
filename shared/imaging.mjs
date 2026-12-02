/*
 * Conditioned virtual HU conversion (P1+).
 *
 * HU is never a bare function of concentration: it is always C -> HU |
 * ImagingCondition. CT type is the upper-level category. Tube voltage / virtual
 * monoenergetic energy is a separate DISCRETE choice below it; it is never a
 * slider. The R-R acquisition mode is a separate indexed categorical factor.
 *
 * The registry contains both sourced literature/vendor estimates and explicit
 * placeholders. A sourced estimate is traceable, but NOT locally validated.
 */

import {
  CALIBRATION_STATUS_PLACEHOLDER, CALIBRATION_STATUS_SOURCED,
  getCalibrationForCondition
} from "./calibration-registry.mjs";

/** Legacy status stays exported for P1/P2/P3 reports: the registry is partially sourced. */
export const CALIBRATION_STATUS = "partially_sourced";
export { CALIBRATION_STATUS_PLACEHOLDER, CALIBRATION_STATUS_SOURCED };

/**
 * Discrete acquisition mode registry. This is deliberately categorical: it has
 * an index, a named factor and a temporal window, never a numeric UI input.
 */
export const ACQUISITION_MODE_FACTORS = Object.freeze({
  dual_source_high_pitch_prospective: Object.freeze({ index: 0, huFactor: 1.08, temporalBlurS: 0.08 }),
  wide_detector_one_beat_axial: Object.freeze({ index: 1, huFactor: 0.94, temporalBlurS: 0.24 }),
  single_source_helical: Object.freeze({ index: 2, huFactor: 1.00, temporalBlurS: 0.16 })
});

/** CT hardware type is distinct from its tube-voltage/energy choices. */
export const CT_TYPES = Object.freeze({
  eid_wide_detector: Object.freeze({
    id: "eid_wide_detector", label: "EID-CT · wide detector", detectorType: "eid", detectorClass: "wide_detector",
    detectorMaterial: "scintillator", acquisitionModes: Object.freeze(["wide_detector_one_beat_axial", "single_source_helical"])
  }),
  eid_dual_source: Object.freeze({
    id: "eid_dual_source", label: "EID-CT · dual source", detectorType: "eid", detectorClass: "dual_source",
    detectorMaterial: "scintillator", acquisitionModes: Object.freeze(["dual_source_high_pitch_prospective"])
  }),
  pcct_cdte: Object.freeze({
    id: "pcct_cdte", label: "PCCT · CdTe", detectorType: "pcct", detectorClass: "photon_counting_cdte",
    detectorMaterial: "CdTe", acquisitionModes: Object.freeze(["dual_source_high_pitch_prospective", "wide_detector_one_beat_axial", "single_source_helical"])
  }),
  pcct_deep_silicon: Object.freeze({
    id: "pcct_deep_silicon", label: "PCCT · deep silicon", detectorType: "pcct", detectorClass: "photon_counting_deep_silicon",
    detectorMaterial: "deep_silicon", acquisitionModes: Object.freeze(["dual_source_high_pitch_prospective", "wide_detector_one_beat_axial"])
  })
});

const CONDITION_DEFINITIONS = Object.freeze([
  { id: "eid_wide_detector_120", ctType: "eid_wide_detector", tubeVoltage: 120, spectrum: "120kVp", energyWeighting: "energy_integrating", kernel: "soft", calibrationId: "cal-eid-wd-120-2026.1" },
  { id: "eid_wide_detector_80", ctType: "eid_wide_detector", tubeVoltage: 80, spectrum: "80kVp", energyWeighting: "energy_integrating", kernel: "soft", calibrationId: "cal-eid-wd-80-2026.1" },
  { id: "eid_dual_source_120", ctType: "eid_dual_source", tubeVoltage: 120, spectrum: "120kVp", energyWeighting: "energy_integrating", kernel: "soft", calibrationId: "cal-eid-ds-120-2026.1" },
  { id: "eid_dual_source_80", ctType: "eid_dual_source", tubeVoltage: 80, spectrum: "80kVp", energyWeighting: "energy_integrating", kernel: "soft", calibrationId: "cal-eid-ds-80-2026.1" },
  { id: "pcct_cdte_70", ctType: "pcct_cdte", tubeVoltage: 70, spectrum: "70keV", energyWeighting: "photon_counting", kernel: "soft", calibrationId: "cal-pcct-cdte-70-2026.1" },
  { id: "pcct_cdte_40", ctType: "pcct_cdte", tubeVoltage: 40, spectrum: "40keV", energyWeighting: "photon_counting", kernel: "soft", calibrationId: "cal-pcct-cdte-40-2026.1" },
  { id: "pcct_deep_silicon_70", ctType: "pcct_deep_silicon", tubeVoltage: 70, spectrum: "70keV", energyWeighting: "photon_counting", kernel: "soft", calibrationId: "cal-pcct-dsi-70-2026.1" }
]);

function makeCondition(definition) {
  const ctType = CT_TYPES[definition.ctType];
  const calibrationRecord = getCalibrationForCondition(definition.id);
  return Object.freeze({
    ...definition, label: `${ctType.label} · ${definition.spectrum}`,
    detectorType: ctType.detectorType, detectorClass: ctType.detectorClass,
    detectorMaterial: ctType.detectorMaterial,
    // Default only. Concrete OEM protocols select a supported discrete mode.
    acquisitionMode: ctType.acquisitionModes[0],
    huPerMgIMl: calibrationRecord.huPerMgIMl,
    noisePenalty: calibrationRecord.noisePenalty,
    cnrReferenceMin: calibrationRecord.cnrReferenceMin,
    calibrationStatus: calibrationRecord.status,
    calibrationSource: calibrationRecord.source.citation,
    calibrationVersion: calibrationRecord.version,
    calibrationDate: calibrationRecord.date,
    calibrationId: calibrationRecord.calibrationId,
    provenanceClass: calibrationRecord.provenanceClass,
    calibrationRecord, validated: false
  });
}

/**
 * ImagingCondition registry. Window width/level deliberately live in
 * EVALUATION_CONDITIONS, not here (physics layer vs display layer).
 */
export const IMAGING_CONDITIONS = Object.freeze(Object.fromEntries(
  CONDITION_DEFINITIONS.map((definition) => [definition.id, makeCondition(definition)])
));

/** The four curves the P1 cross-vendor / cross-condition demo must render. */
export const CROSS_VENDOR_DEMO_CONDITION_IDS = Object.freeze([
  "eid_wide_detector_120", "eid_wide_detector_80", "pcct_cdte_70", "pcct_deep_silicon_70"
]);

/** Display / evaluation side. Window and ROI sampling never enter ImagingCondition. */
export const EVALUATION_CONDITIONS = Object.freeze({
  ccta: { id: "ccta", label: "CCTA", target: "aortic_root", windowWidth: 800, windowLevel: 100, roiSampling: "mean", targetHu: 350 },
  ctpa: { id: "ctpa", label: "CTPA", target: "pulmonary_artery", windowWidth: 700, windowLevel: 100, roiSampling: "mean", targetHu: 250 }
});

const EPSILON = 1e-12;
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

export function listCtTypes() { return Object.values(CT_TYPES); }
export function listSpectrumOptions(ctTypeId) {
  if (!CT_TYPES[ctTypeId]) throw new Error(`Unknown CT type: ${ctTypeId}`);
  return CONDITION_DEFINITIONS.filter((condition) => condition.ctType === ctTypeId)
    .map((condition) => Object.freeze({ ctType: ctTypeId, value: condition.tubeVoltage, unit: condition.spectrum.endsWith("kVp") ? "kVp" : "keV", label: condition.spectrum, imagingId: condition.id }));
}
export function resolveImagingConditionId(ctTypeId, tubeVoltage) {
  if (!CT_TYPES[ctTypeId]) throw new Error(`Unknown CT type: ${ctTypeId}`);
  const match = CONDITION_DEFINITIONS.find((condition) => condition.ctType === ctTypeId && condition.tubeVoltage === Number(tubeVoltage));
  if (!match) throw new Error(`No imaging condition for CT type ${ctTypeId} at ${tubeVoltage}`);
  return match.id;
}

export function getImagingCondition(imagingId) {
  const imaging = IMAGING_CONDITIONS[imagingId];
  if (!imaging) throw new Error(`Unknown imaging condition: ${imagingId}`);
  return imaging;
}
export function getEvaluationCondition(evaluationId) {
  const evaluation = EVALUATION_CONDITIONS[evaluationId];
  if (!evaluation) throw new Error(`Unknown evaluation condition: ${evaluationId}`);
  return evaluation;
}

/** Reserved body-size interface. It is illustrative, not locally validated. */
export function patientAttenuationFactor({ weightKg, waterEquivalentDiameterMm = null, detectorType }) {
  const bodyTerm = waterEquivalentDiameterMm == null ? Math.max(0, weightKg - 70) / 100 : Math.max(0, waterEquivalentDiameterMm - 300) / 500;
  const detectorModifier = detectorType === "pcct" ? 0.55 : 1;
  return clamp(1 - 0.18 * bodyTerm * detectorModifier, 0.65, 1);
}

function modeFactor(acquisitionMode) {
  const factor = ACQUISITION_MODE_FACTORS[acquisitionMode];
  if (!factor) throw new Error(`Unknown acquisition mode: ${acquisitionMode}`);
  return factor;
}

/** Forward conversion, optionally with a named discrete acquisition mode. */
export function concentrationToHu(concentrationMgMl, imagingInput, { attenuation = 1, acquisitionMode = null } = {}) {
  const imaging = typeof imagingInput === "string" ? getImagingCondition(imagingInput) : imagingInput;
  const mode = acquisitionMode ? modeFactor(acquisitionMode) : { huFactor: 1 };
  return concentrationMgMl * imaging.huPerMgIMl * attenuation * mode.huFactor;
}
export function conditionNoiseStd(imagingInput) {
  const imaging = typeof imagingInput === "string" ? getImagingCondition(imagingInput) : imagingInput;
  return imaging.huPerMgIMl * imaging.noisePenalty;
}
export function cnrProxy({ signalHu, backgroundHu = 0, imaging }) {
  const condition = typeof imaging === "string" ? getImagingCondition(imaging) : imaging;
  const noise = conditionNoiseStd(condition);
  if (noise < EPSILON) return 0;
  return Math.abs(signalHu - backgroundHu) / noise;
}

/** Compare several conditions on one shared concentration curve. */
export function compareConditions(points, conditionIds, { attenuation = 1 } = {}) {
  if (!Array.isArray(points) || points.length === 0) throw new Error("compareConditions needs a non-empty concentration curve.");
  return conditionIds.map((imagingId) => {
    const imaging = getImagingCondition(imagingId);
    const curve = points.map((point) => {
      const hu = concentrationToHu(point.mgIml, imaging, { attenuation });
      return { tS: point.tS, mgIml: point.mgIml, hu, cnrProxy: cnrProxy({ signalHu: hu, imaging }) };
    });
    let peakIndex = 0;
    for (let i = 1; i < curve.length; i += 1) if (curve[i].hu > curve[peakIndex].hu) peakIndex = i;
    return {
      imagingId, label: imaging.label, calibrationStatus: imaging.calibrationStatus,
      calibrationId: imaging.calibrationId, calibrationVersion: imaging.calibrationVersion,
      huPerMgIMl: imaging.huPerMgIMl, noisePenalty: imaging.noisePenalty, cnrReferenceMin: imaging.cnrReferenceMin,
      curve, peakHu: curve[peakIndex].hu, peakTimeS: curve[peakIndex].tS, cnrProxyAtPeak: curve[peakIndex].cnrProxy
    };
  });
}
