/*
 * Conditioned virtual HU conversion (P1).
 *
 * HU is never a bare function of concentration: it is always
 * C -> HU | ImagingCondition. This module holds the vendor-independent imaging
 * condition registry, the patient attenuation interface, and the forward
 * conversion shared by the 0D engine, the 3D local-mixing stage, and the
 * cross-vendor comparison.
 *
 * CALIBRATION WARNING: every huPerMgIMl / noisePenalty value here is an
 * ILLUSTRATIVE PLACEHOLDER. Nothing in this file is validated. Do not present
 * these numbers as measured, and do not use them for clinical decisions.
 */

/** Machine-readable marker so downstream code can refuse to treat these as validated. */
export const CALIBRATION_STATUS = "illustrative_placeholder";

const PLACEHOLDER_SOURCE = "Illustrative v1 placeholder; replace with phantom/literature calibration.";

/**
 * ImagingCondition registry. Window width/level deliberately live in
 * EVALUATION_CONDITIONS, not here (physics layer vs display layer).
 */
export const IMAGING_CONDITIONS = Object.freeze({
  eid_120: {
    id: "eid_120", label: "EID · 120 kVp", detectorType: "eid", detectorMaterial: "scintillator",
    acquisitionMode: "single_source", spectrum: "120kVp", energyWeighting: "energy_integrating",
    kernel: "soft", huPerMgIMl: 25, noisePenalty: 1.0, cnrReferenceMin: 8,
    calibrationStatus: CALIBRATION_STATUS, calibrationSource: PLACEHOLDER_SOURCE
  },
  eid_100: {
    id: "eid_100", label: "EID · 100 kVp", detectorType: "eid", detectorMaterial: "scintillator",
    acquisitionMode: "single_source", spectrum: "100kVp", energyWeighting: "energy_integrating",
    kernel: "soft", huPerMgIMl: 30, noisePenalty: 1.15, cnrReferenceMin: 8,
    calibrationStatus: CALIBRATION_STATUS, calibrationSource: PLACEHOLDER_SOURCE
  },
  eid_80: {
    id: "eid_80", label: "EID · 80 kVp", detectorType: "eid", detectorMaterial: "scintillator",
    acquisitionMode: "single_source", spectrum: "80kVp", energyWeighting: "energy_integrating",
    kernel: "soft", huPerMgIMl: 38, noisePenalty: 1.45, cnrReferenceMin: 8,
    calibrationStatus: CALIBRATION_STATUS, calibrationSource: PLACEHOLDER_SOURCE
  },
  pcct_cdte_70: {
    id: "pcct_cdte_70", label: "PCCT CdTe · 70 keV", detectorType: "pcct", detectorMaterial: "CdTe",
    acquisitionMode: "single_source_spectral", spectrum: "70keV", energyWeighting: "photon_counting",
    kernel: "soft", huPerMgIMl: 32, noisePenalty: 1.12, cnrReferenceMin: 8,
    calibrationStatus: CALIBRATION_STATUS, calibrationSource: PLACEHOLDER_SOURCE
  },
  pcct_deep_silicon_70: {
    id: "pcct_deep_silicon_70", label: "PCCT deep-silicon · 70 keV", detectorType: "pcct",
    detectorMaterial: "deep_silicon", acquisitionMode: "single_source_spectral", spectrum: "70keV",
    energyWeighting: "photon_counting", kernel: "soft", huPerMgIMl: 30, noisePenalty: 1.18,
    cnrReferenceMin: 8, calibrationStatus: CALIBRATION_STATUS, calibrationSource: PLACEHOLDER_SOURCE
  },
  pcct_cdte_40: {
    id: "pcct_cdte_40", label: "PCCT CdTe · 40 keV", detectorType: "pcct", detectorMaterial: "CdTe",
    acquisitionMode: "single_source_spectral", spectrum: "40keV", energyWeighting: "photon_counting",
    kernel: "soft", huPerMgIMl: 52, noisePenalty: 2.25, cnrReferenceMin: 8,
    calibrationStatus: CALIBRATION_STATUS,
    calibrationSource: "Illustrative low-energy placeholder; inverse optimization must keep the CNR constraint."
  }
});

/** Display / evaluation side. Window and ROI sampling never enter ImagingCondition. */
export const EVALUATION_CONDITIONS = Object.freeze({
  ccta: { id: "ccta", label: "CCTA", target: "aortic_root", windowWidth: 800, windowLevel: 100, roiSampling: "mean", targetHu: 350 },
  ctpa: { id: "ctpa", label: "CTPA", target: "pulmonary_artery", windowWidth: 700, windowLevel: 100, roiSampling: "mean", targetHu: 250 }
});

/** The four curves the P1 cross-vendor / cross-condition demo must render. */
export const CROSS_VENDOR_DEMO_CONDITION_IDS = Object.freeze([
  "eid_120", "eid_80", "pcct_cdte_70", "pcct_deep_silicon_70"
]);

const EPSILON = 1e-12;

function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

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

/**
 * Patient attenuation interface. This is the reserved
 * patient_attenuation_factor(weight/Dw, detector_type) signature from the
 * design doc; the body-size model is illustrative, not validated.
 */
export function patientAttenuationFactor({ weightKg, waterEquivalentDiameterMm = null, detectorType }) {
  const bodyTerm = waterEquivalentDiameterMm == null ? Math.max(0, weightKg - 70) / 100 : Math.max(0, waterEquivalentDiameterMm - 300) / 500;
  const detectorModifier = detectorType === "pcct" ? 0.55 : 1;
  return clamp(1 - 0.18 * bodyTerm * detectorModifier, 0.65, 1);
}

/**
 * Forward conversion: local iodine concentration -> HU under one imaging
 * condition. Linear in concentration; the condition supplies the slope and the
 * patient supplies the attenuation factor.
 */
export function concentrationToHu(concentrationMgMl, imagingInput, { attenuation = 1 } = {}) {
  const imaging = typeof imagingInput === "string" ? getImagingCondition(imagingInput) : imagingInput;
  return concentrationMgMl * imaging.huPerMgIMl * attenuation;
}

/** Derive an illustrative HU noise scale from the condition's noise penalty. */
export function conditionNoiseStd(imagingInput) {
  const imaging = typeof imagingInput === "string" ? getImagingCondition(imagingInput) : imagingInput;
  return imaging.huPerMgIMl * imaging.noisePenalty;
}

/** CNR proxy for a given contrast above background, under one condition. */
export function cnrProxy({ signalHu, backgroundHu = 0, imaging }) {
  const condition = typeof imaging === "string" ? getImagingCondition(imaging) : imaging;
  const noise = conditionNoiseStd(condition);
  if (noise < EPSILON) return 0;
  return Math.abs(signalHu - backgroundHu) / noise;
}

/**
 * Compare several imaging conditions on one shared concentration curve.
 * `points` is a [{ tS, mgIml }] series; the output is one HU curve per condition
 * so the demo can render them side by side with per-condition CNR labels.
 */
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
      huPerMgIMl: imaging.huPerMgIMl, noisePenalty: imaging.noisePenalty, cnrReferenceMin: imaging.cnrReferenceMin,
      curve, peakHu: curve[peakIndex].hu, peakTimeS: curve[peakIndex].tS, cnrProxyAtPeak: curve[peakIndex].cnrProxy
    };
  });
}
