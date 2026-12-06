/*
 * P6 ROI-average stenosis assessment.
 *
 * This is a transport-kernel assessment, not a CT-FFR solver. It answers the
 * P6 question at the downstream ROI: is enhancement sufficient, is the peak
 * delayed, and does the modeled dispersion imply a qualitative risk of a
 * spatially non-uniform pseudo filling defect? The qualitative item is kept
 * clearly separate from an anatomic diagnosis or CT-FFR result.
 */

import { computeLocalMixing } from "./local-mixing.mjs";
import { getStenosisKernel } from "./transfer-kernels.mjs";

export const STENOSIS_ASSESSMENT_VERSION = "p6-stenosis-roi-v1";

function peak(points, key) {
  let index = 0;
  for (let i = 1; i < points.length; i += 1) if (points[i][key] > points[index][key]) index = i;
  return { index, timeS: points[index].tS, value: points[index][key] };
}

function requireAif(aif) {
  if (!Array.isArray(aif) || aif.length < 2) throw new Error("stenosis assessment requires an AIF with at least two points");
  for (const point of aif) if (!Number.isFinite(point.tS) || !Number.isFinite(point.mgIml)) throw new Error("stenosis AIF points must be finite");
}

/**
 * Apply a single grade-specific delay, extra dispersion, and attenuation to a
 * 0D AIF. The spatial filling statement is a qualitative flag derived from the
 * calibrated severity class; it is never presented as a CT-FFR calculation.
 */
export function assessStenosisRoi({ aif, gradeId, targetHu, huPerMgIMl, attenuation = 1 } = {}) {
  requireAif(aif);
  const grade = getStenosisKernel(gradeId);
  if (!(Number.isFinite(targetHu) && targetHu > 0)) throw new Error("stenosis assessment needs a positive target HU");
  if (!(Number.isFinite(huPerMgIMl) && huPerMgIMl > 0)) throw new Error("stenosis assessment needs a positive HU slope");
  if (!(Number.isFinite(attenuation) && attenuation > 0)) throw new Error("stenosis assessment attenuation must be positive");

  const geometry = Object.freeze({
    id: grade.id, label: grade.label, kind: "stenosis",
    delayS: grade.delayS, dispersionS: grade.extraDispersionS,
    attenuation: grade.attenuation, stenosisFraction: grade.maxPercent / 100
  });
  const mixing = computeLocalMixing({ aif, geometry });
  const inletPeak = peak(aif, "mgIml");
  const roiPeak = peak(mixing.points, "roiMgMl");
  const peakHu = roiPeak.value * huPerMgIMl * attenuation;
  const peakDelayS = roiPeak.timeS - inletPeak.timeS;
  const sufficient = peakHu >= targetHu;
  return Object.freeze({
    version: STENOSIS_ASSESSMENT_VERSION,
    grade, geometry, targetHu, peakHu, sufficient,
    inletPeakTimeS: inletPeak.timeS, roiPeakTimeS: roiPeak.timeS, peakDelayS,
    peakAttenuation: mixing.metrics.peakAttenuation,
    dispersionFwhmBroadeningS: mixing.metrics.fwhmBroadeningS,
    downstreamSpatialFilling: Object.freeze({
      qualitative: true,
      uniformity: grade.fillingUniformity,
      pseudoFillingDefectRisk: grade.pseudoFillingDefectRisk,
      ctFfrInterpretation: grade.pseudoFillingDefectRisk === "high"
        ? "Potential downstream non-uniform filling is a qualitative confounder; this model does not calculate CT-FFR."
        : "No high-risk pseudo filling-defect flag from this ROI-average kernel; this model does not calculate CT-FFR."
    }),
    points: mixing.points
  });
}
