/*
 * Research-only image-quality assessment for the declared anatomy window.
 *
 * HU alone is not a protocol recommendation: low-kVp EID-CT increases iodine
 * attenuation but also increases quantum noise through its energy-integrating
 * scintillator detector chain. This module turns the registry's condition-level
 * noise penalty into an explicit estimated noise / CNR / target-HU assessment.
 * Values are model estimates, not patient-specific dose or clinical advice.
 */
import { EVALUATION_CONDITIONS, IMAGING_CONDITIONS, concentrationToHu, conditionNoiseStd, getEvaluationCondition, getImagingCondition, patientAttenuationFactor } from "./imaging.mjs";

export const IMAGE_QUALITY_VERSION = "image-quality-v1";
export const BASE_NOISE_HU = 18;

export const ANATOMY_WINDOWS = Object.freeze({
  ccta: Object.freeze({ id: "ccta", backgroundHu: 50, maxNoiseHu: 32, targetHu: EVALUATION_CONDITIONS.ccta.targetHu, cnrMin: 8 }),
  ctpa: Object.freeze({ id: "ctpa", backgroundHu: 40, maxNoiseHu: 32, targetHu: EVALUATION_CONDITIONS.ctpa.targetHu, cnrMin: 8 }),
  head_neck_cta: Object.freeze({ id: "head_neck_cta", backgroundHu: 45, maxNoiseHu: 32, targetHu: EVALUATION_CONDITIONS.head_neck_cta.targetHu, cnrMin: 8 }),
  abdominal_liver_cta: Object.freeze({ id: "abdominal_liver_cta", backgroundHu: 65, maxNoiseHu: 35, targetHu: EVALUATION_CONDITIONS.abdominal_liver_cta.targetHu, cnrMin: 7 })
});

function finite(value, label) { if (!Number.isFinite(value)) throw new Error(`${label} must be finite`); return value; }

/** Estimated image noise in HU at the selected condition and body attenuation. */
export function estimateNoiseHu({ imaging, attenuation = 1 }) {
  const condition = typeof imaging === "string" ? getImagingCondition(imaging) : imaging;
  finite(attenuation, "attenuation");
  if (!(attenuation > 0)) throw new Error("attenuation must be positive");
  // conditionNoiseStd preserves the existing condition-level relative penalty.
  // Divide out slope so this is an image-noise estimate rather than iodine slope.
  return BASE_NOISE_HU * condition.noisePenalty / attenuation;
}

export function assessImageQuality({ peakHu, imaging, evaluationId, attenuation = 1 }) {
  finite(peakHu, "peakHu");
  const condition = typeof imaging === "string" ? getImagingCondition(imaging) : imaging;
  const window = ANATOMY_WINDOWS[evaluationId] ?? getEvaluationCondition(evaluationId);
  const noiseHu = estimateNoiseHu({ imaging: condition, attenuation });
  const cnr = Math.abs(peakHu - window.backgroundHu) / noiseHu;
  const huPass = peakHu >= window.targetHu;
  const cnrPass = cnr >= window.cnrMin;
  const noisePass = noiseHu <= window.maxNoiseHu;
  return Object.freeze({
    version: IMAGE_QUALITY_VERSION, anatomy: window.id, peakHu, noiseHu, cnr,
    targetHu: window.targetHu, cnrMin: window.cnrMin, maxNoiseHu: window.maxNoiseHu,
    huPass, cnrPass, noisePass, pass: huPass && cnrPass && noisePass,
    detectorType: condition.detectorType, energy: condition.tubeVoltage, spectrum: condition.spectrum,
    calibrationStatus: condition.calibrationStatus, model: "research_estimate"
  });
}

/**
 * Rank discrete registered conditions for the current 0D concentration and
 * anatomy window. A candidate must meet HU, CNR, and noise gates to be marked
 * suitable; ranking never changes the user's selected condition automatically.
 */
export function rankImagingConditions({ peakRoiMgMl, evaluationId, weightKg }) {
  finite(peakRoiMgMl, "peakRoiMgMl");
  const rows = Object.values(IMAGING_CONDITIONS).map((condition) => {
    const attenuation = patientAttenuationFactor({ weightKg, detectorType: condition.detectorType });
    const peakHu = concentrationToHu(peakRoiMgMl, condition, { attenuation });
    const assessment = assessImageQuality({ peakHu, imaging: condition, evaluationId, attenuation });
    // Prefer passed candidates; then CNR margin, then lower noise and closest HU.
    const score = (assessment.pass ? 1e6 : 0) + (assessment.cnr - assessment.cnrMin) * 100 - assessment.noiseHu - Math.abs(assessment.peakHu - assessment.targetHu) * 0.05;
    return Object.freeze({ conditionId: condition.id, ctType: condition.ctType, score, ...assessment });
  });
  rows.sort((a, b) => b.score - a.score || a.noiseHu - b.noiseHu || a.conditionId.localeCompare(b.conditionId));
  return Object.freeze(rows);
}

// Kept exported for diagnostics: the legacy CNR proxy uses slope*penalty,
// whereas the quality layer uses a direct HU noise estimate.
export function legacyConditionNoiseStd(imaging) { return conditionNoiseStd(imaging); }
