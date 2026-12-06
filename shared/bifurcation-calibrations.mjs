/* Generated from verified P6 OpenFOAM receipts by scripts/promote-bifurcation-calibrations.mjs. */
export const BIFURCATION_CALIBRATION_VERSION = "p6-bifurcation-promotion-v1";
export const PROMOTED_BIFURCATION_CALIBRATIONS = Object.freeze({
  "carotid_head_neck": {
    "id": "carotid_head_neck",
    "version": "p6-bifurcation-promotion-v1",
    "status": "calibrated_openfoam",
    "caseCount": 3,
    "caseIds": [
      "symmetric",
      "ica_dominant",
      "eca_dominant"
    ],
    "artifactRoot": "container/p5/bifurcation-calibration/carotid_head_neck",
    "inputAif": {
      "peakTimeS": 16.25,
      "peakMgIml": 16.040705
    },
    "splitRatio": 0.5000000000196999,
    "delayS": 0.37466666666666626,
    "extraDispersionS": 0.0057348835113629785,
    "observedBranchTimingStdS": 0.0057348835113629785,
    "attenuation": 0.999826997150894
  },
  "aortoiliac_abdominal": {
    "id": "aortoiliac_abdominal",
    "version": "p6-bifurcation-promotion-v1",
    "status": "calibrated_openfoam",
    "caseCount": 3,
    "caseIds": [
      "symmetric",
      "left_dominant",
      "right_dominant"
    ],
    "artifactRoot": "container/p5/bifurcation-calibration/aortoiliac_abdominal",
    "inputAif": {
      "peakTimeS": 16.25,
      "peakMgIml": 16.040705
    },
    "splitRatio": 0.49999999999598893,
    "delayS": 0.2666666666666657,
    "extraDispersionS": 0.002,
    "observedBranchTimingStdS": 0.0009428090415832157,
    "attenuation": 0.9999135291746839
  },
  "coronary_ccta": {
    "id": "coronary_ccta",
    "version": "p6-bifurcation-promotion-v1",
    "status": "calibrated_openfoam",
    "caseCount": 3,
    "caseIds": [
      "symmetric",
      "side_branch_30",
      "side_branch_50"
    ],
    "artifactRoot": "container/p5/bifurcation-calibration/coronary_ccta",
    "inputAif": {
      "peakTimeS": 16.25,
      "peakMgIml": 16.040705
    },
    "splitRatio": 0.5082299990739018,
    "delayS": 0.4646666666666661,
    "extraDispersionS": 0.015520595635762961,
    "observedBranchTimingStdS": 0.015520595635762961,
    "attenuation": 0.9995704268089631
  }
});
