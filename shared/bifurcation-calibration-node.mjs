/*
 * Node-only verifier and aggregator for the promoted P6 OpenFOAM bifurcation
 * receipts. The browser receives the resulting compact registry only; it never
 * reads local solver artifacts or starts a CFD calculation.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const BIFURCATION_RECEIPT_VERSION = "p6-bifurcation-receipt-v1";
export const BIFURCATION_PROMOTION_VERSION = "p6-bifurcation-promotion-v1";

const ROOT = fileURLToPath(new URL("../container/p5/bifurcation-calibration/", import.meta.url));
const AIF_PEAK_MGIML = 16.040705;
const AIF_PEAK_TIME_S = 16.25;
const MIN_DISPERSION_S = 0.002;

export const BIFURCATION_CASE_PLANS = Object.freeze({
  carotid_head_neck: Object.freeze(["symmetric", "ica_dominant", "eca_dominant"]),
  aortoiliac_abdominal: Object.freeze(["symmetric", "left_dominant", "right_dominant"]),
  coronary_ccta: Object.freeze(["symmetric", "side_branch_30", "side_branch_50"])
});

function readReceipt(classId, caseId) {
  const path = `${ROOT}${classId}/${caseId}/receipt.json`;
  return { path, receipt: JSON.parse(readFileSync(path, "utf8")) };
}

function requireValidReceipt({ path, receipt }, classId, caseId) {
  const failures = [];
  if (receipt.version !== BIFURCATION_RECEIPT_VERSION) failures.push("receipt version");
  if (receipt.case?.classId !== classId || receipt.case?.caseId !== caseId) failures.push("case identity");
  if (receipt.case?.geometry !== "idealized_structured_t_bifurcation") failures.push("geometry provenance");
  if (receipt.mesh?.negativeVolumeCount !== 0 || receipt.mesh?.meshOk !== true) failures.push("mesh gate");
  for (const key of ["maxNonOrthogonalityDeg", "maxSkewness", "cellCount"]) if (!Number.isFinite(receipt.mesh?.[key])) failures.push(`mesh.${key}`);
  if (receipt.solver?.reachedEndTime !== true || !(receipt.solver?.finalResidual > 0 && receipt.solver.finalResidual <= 1e-5) || !(receipt.solver?.timeSteps > 0)) failures.push("solver gate");
  if (!(receipt.outlet?.observedLeftSplitRatio > 0 && receipt.outlet.observedLeftSplitRatio < 1) || !(receipt.outlet?.splitSamples > 0)) failures.push("outlet split");
  for (const branch of ["left", "right"]) {
    const value = receipt.outlet?.[branch];
    if (!(Number.isFinite(value?.peakTimeS) && Number.isFinite(value?.peakMgIml) && value.peakMgIml >= 0 && value.samples > 0)) failures.push(`outlet.${branch}`);
  }
  if (failures.length) throw new Error(`P6 bifurcation receipt refused (${path}): ${failures.join(", ")}`);
}

/**
 * Validate all committed receipts and derive the 0D target-bed parameters.
 * Delay is the mean outlet peak offset from the committed 0D inlet AIF. Extra
 * dispersion is the observed inter-branch timing spread, floored at 2 ms to
 * keep the discrete Gaussian kernel nondegenerate. Attenuation is the mean
 * outlet/inlet peak ratio. These parameters apply only to this idealized P1
 * validation family and are not a patient-specific or broad-CFD calibration.
 */
export function promoteBifurcationCalibrations() {
  const promoted = {};
  for (const [classId, plan] of Object.entries(BIFURCATION_CASE_PLANS)) {
    const verified = plan.map((caseId) => {
      const record = readReceipt(classId, caseId);
      requireValidReceipt(record, classId, caseId);
      return record;
    });
    const splits = verified.map(({ receipt }) => receipt.outlet.observedLeftSplitRatio);
    const branches = verified.flatMap(({ receipt }) => [receipt.outlet.left, receipt.outlet.right]);
    const delays = branches.map((branch) => branch.peakTimeS - AIF_PEAK_TIME_S);
    const delayS = delays.reduce((sum, value) => sum + value, 0) / delays.length;
    const delayVariance = delays.reduce((sum, value) => sum + (value - delayS) ** 2, 0) / delays.length;
    const extraDispersionS = Math.max(MIN_DISPERSION_S, Math.sqrt(delayVariance));
    promoted[classId] = Object.freeze({
      id: classId,
      version: BIFURCATION_PROMOTION_VERSION,
      status: "calibrated_openfoam",
      caseCount: verified.length,
      caseIds: Object.freeze(plan),
      artifactRoot: `container/p5/bifurcation-calibration/${classId}`,
      inputAif: Object.freeze({ peakTimeS: AIF_PEAK_TIME_S, peakMgIml: AIF_PEAK_MGIML }),
      splitRatio: splits.reduce((sum, value) => sum + value, 0) / splits.length,
      delayS,
      extraDispersionS,
      observedBranchTimingStdS: Math.sqrt(delayVariance),
      attenuation: branches.reduce((sum, branch) => sum + branch.peakMgIml, 0) / branches.length / AIF_PEAK_MGIML
    });
  }
  return Object.freeze(promoted);
}
