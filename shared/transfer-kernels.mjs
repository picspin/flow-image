/*
 * P6 0D transfer-kernel registry.
 *
 * The four-compartment model produces the systemic arterial input function
 * (AIF). This registry maps that AIF to a named target bed with delay,
 * dispersion, and attenuation. It is deliberately a small 0D calibration
 * surface for protocol/TDC work — it is not a field surrogate and it never
 * places 3D CFD in the inverse-search loop.
 *
 * Bifurcation classes carry a calibration receipt. The initial receipts are
 * marked `pending_openfoam_calibration` until their 2–3 deterministic OpenFOAM
 * cases have been accumulated and promoted as P6 reference evidence. The 0D
 * engine can still use explicit research parameters, but a caller must not call
 * them CFD-calibrated before that receipt is complete.
 */

import { BIFURCATION_CALIBRATION_VERSION, PROMOTED_BIFURCATION_CALIBRATIONS } from "./bifurcation-calibrations.mjs";
import {
  LIVER_DUAL_INPUT_PARAMETERS, LIVER_PROVENANCE_CLASS, liverDualInputBlock
} from "./liver-dual-input.mjs";

export const TRANSFER_KERNEL_VERSION = "p6-transfer-kernels-v2";
export { BIFURCATION_CALIBRATION_VERSION };

const freeze = (value) => Object.freeze(value);

/**
 * Three P6 idealized-3D OpenFOAM calibration classes. Each has three promoted
 * receipts: valid mesh, completed solve, finite residual, outlet TEC and split.
 * These are calibration-style P1 field-validation evidence, not patient-specific
 * prediction or a broad-CFD retraining corpus.
 */
export const BIFURCATION_CALIBRATIONS = freeze({
  carotid_head_neck: freeze({
    ...PROMOTED_BIFURCATION_CALIBRATIONS.carotid_head_neck,
    anatomy: "head_neck", geometry: "carotid_bifurcation",
    casePlan: freeze(["symmetric", "ica_dominant", "eca_dominant"]),
    note: "Three verified idealized 3D OpenFOAM cases promoted for a 0D transfer-kernel calibration receipt."
  }),
  aortoiliac_abdominal: freeze({
    ...PROMOTED_BIFURCATION_CALIBRATIONS.aortoiliac_abdominal,
    anatomy: "abdominal", geometry: "aortoiliac_bifurcation",
    casePlan: freeze(["symmetric", "left_dominant", "right_dominant"]),
    note: "Three verified idealized 3D OpenFOAM cases promoted for a 0D transfer-kernel calibration receipt."
  }),
  coronary_ccta: freeze({
    ...PROMOTED_BIFURCATION_CALIBRATIONS.coronary_ccta,
    anatomy: "ccta", geometry: "coronary_bifurcation",
    casePlan: freeze(["symmetric", "side_branch_30", "side_branch_50"]),
    note: "Three verified idealized 3D OpenFOAM cases promoted for P1 display and validation only; the frozen P0 CCTA inverse baseline remains identity."
  })
});

/** Named target-bed kernels. Liver keeps dual arterial/portal inputs explicit. */
export const TARGET_KERNELS = freeze({
  ccta: freeze({
    id: "ccta", label: "CCTA coronary artery", delayS: 0.0, dispersionS: 0.000001, attenuation: 1.0,
    bifurcationClass: "coronary_ccta", targetHu: 350, minHu: 300, maxHu: 420, preferredTriggerHu: 120,
    note: "P0 baseline remains aortic-root 0D. Coronary bifurcation calibration is applied only in the P1 local-field validation/display route."
  }),
  ctpa: freeze({
    id: "ctpa", label: "CTPA pulmonary artery", delayS: 0.0, dispersionS: 0.000001, attenuation: 1.0,
    bifurcationClass: null, targetHu: 250, minHu: 250, maxHu: null, preferredTriggerHu: null
  }),
  head_neck_cta: freeze({
    id: "head_neck_cta", label: "Head-neck CTA carotid/MCA",
    delayS: BIFURCATION_CALIBRATIONS.carotid_head_neck.delayS,
    dispersionS: BIFURCATION_CALIBRATIONS.carotid_head_neck.extraDispersionS,
    attenuation: BIFURCATION_CALIBRATIONS.carotid_head_neck.attenuation,
    bifurcationClass: "carotid_head_neck", targetHu: 360, minHu: 300, maxHu: 420, preferredTriggerHu: 120,
    triggerRangeHu: freeze([90, 150]),
    calibrationSource: "p6-bifurcation-promotion-v1",
    anchor: "User-supplied P6 validation anchor: common carotid/MCA 300–420 HU diagnosable; trigger 90–150 HU with 120 HU preferred."
  }),
  abdominal_liver_cta: freeze({
    id: "abdominal_liver_cta", label: "Abdominal CTA liver arterial/portal",
    // The hepatic-artery chain is the base kernel; the portal chain is composed
    // onto it by the dual-input block below (delay + dispersion + attenuation).
    delayS: LIVER_DUAL_INPUT_PARAMETERS.hepaticArterialDelayS,
    dispersionS: LIVER_DUAL_INPUT_PARAMETERS.hepaticArterialDispersionS,
    attenuation: LIVER_DUAL_INPUT_PARAMETERS.hepaticArterialAttenuation,
    bifurcationClass: "aortoiliac_abdominal", targetHu: 300, minHu: 250, maxHu: 400, preferredTriggerHu: 120,
    dualInput: liverDualInputBlock(LIVER_DUAL_INPUT_PARAMETERS),
    // The parenchyma HU prediction is a sourced literature estimate, not a
    // locally validated result. The gates in ./liver-dual-input.mjs can only
    // confirm internal consistency with the published curves.
    status: "literature_estimate",
    provenanceClass: LIVER_PROVENANCE_CLASS,
    locallyValidated: false,
    parameterSource: "shared/liver-dual-input.mjs",
    note: "Minimal dual-input liver-bed form: hepatic-artery chain plus a merged splanchnic/portal equivalent kernel, weighted by blood-supply share. No 1D arterial tree and no new compartment."
  })
});

/** Three ROI-average stenosis grades with one dispersion and one attenuation parameter each. */
export const STENOSIS_KERNELS = freeze({
  stenosis_30_49: freeze({ id: "stenosis_30_49", minPercent: 30, maxPercent: 49, label: "30–49%", delayS: 0.18, extraDispersionS: 0.45, attenuation: 0.91, fillingUniformity: "uniform", pseudoFillingDefectRisk: "low" }),
  stenosis_50_69: freeze({ id: "stenosis_50_69", minPercent: 50, maxPercent: 69, label: "50–69%", delayS: 0.42, extraDispersionS: 0.95, attenuation: 0.77, fillingUniformity: "heterogeneous", pseudoFillingDefectRisk: "moderate" }),
  stenosis_70_99: freeze({ id: "stenosis_70_99", minPercent: 70, maxPercent: 99, label: "70–99%", delayS: 0.88, extraDispersionS: 1.75, attenuation: 0.58, fillingUniformity: "heterogeneous", pseudoFillingDefectRisk: "high" })
});

export function getTargetKernel(id) {
  const kernel = TARGET_KERNELS[id];
  if (!kernel) throw new Error(`Unknown target transfer kernel: ${id}`);
  return kernel;
}
export function getStenosisKernel(id) {
  const kernel = STENOSIS_KERNELS[id];
  if (!kernel) throw new Error(`Unknown stenosis transfer kernel: ${id}`);
  return kernel;
}
export function getBifurcationCalibration(id) {
  const calibration = BIFURCATION_CALIBRATIONS[id];
  if (!calibration) throw new Error(`Unknown bifurcation calibration: ${id}`);
  return calibration;
}

/** Return the receipt status without conflating a 0D initialization with CFD evidence. */
export function bifurcationCalibrationStatus(kernel) {
  if (!kernel.bifurcationClass) return freeze({ available: false, status: "not_applicable", caseCount: 0 });
  const calibration = getBifurcationCalibration(kernel.bifurcationClass);
  return freeze({
    available: calibration.status === "calibrated_openfoam" && calibration.caseCount >= calibration.casePlan.length,
    status: calibration.status,
    caseCount: calibration.caseCount,
    casePlan: calibration.casePlan,
    artifactRoot: calibration.artifactRoot ?? null,
    version: calibration.version ?? null
  });
}
