import test from "node:test";
import assert from "node:assert/strict";
import { BIFURCATION_CALIBRATIONS, TARGET_KERNELS, bifurcationCalibrationStatus } from "../shared/transfer-kernels.mjs";
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";

const CLASS_IDS = ["carotid_head_neck", "aortoiliac_abdominal", "coronary_ccta"];

test("P6 calibration promotion accepts only three complete verified OpenFOAM receipt sets", () => {
  for (const id of CLASS_IDS) {
    const calibration = BIFURCATION_CALIBRATIONS[id];
    assert.equal(calibration.status, "calibrated_openfoam");
    assert.equal(calibration.caseCount, 3);
    assert.deepEqual(calibration.caseIds, calibration.casePlan);
    assert.match(calibration.artifactRoot, new RegExp(`/${id}$`));
    assert.ok(calibration.splitRatio > 0 && calibration.splitRatio < 1);
    assert.ok(calibration.delayS >= 0);
    assert.ok(calibration.extraDispersionS > 0);
    assert.ok(calibration.attenuation > 0 && calibration.attenuation <= 1);
  }
});

test("P6 calibrated carotid transfer kernel is consumed by the head-neck 0D route", () => {
  const calibration = BIFURCATION_CALIBRATIONS.carotid_head_neck;
  const kernel = TARGET_KERNELS.head_neck_cta;
  assert.equal(kernel.delayS, calibration.delayS);
  assert.equal(kernel.dispersionS, calibration.extraDispersionS);
  assert.equal(kernel.attenuation, calibration.attenuation);
  const status = bifurcationCalibrationStatus(kernel);
  assert.equal(status.available, true);
  assert.equal(status.status, "calibrated_openfoam");
  const result = simulate({ ...createDefaultInput(), scenario: "head_neck_cta", evaluationId: "head_neck_cta" });
  assert.equal(result.metadata.bifurcationCalibration.status, "calibrated_openfoam");
  assert.equal(result.metadata.model, "four_compartment_0d");
});

test("P6 differential: identity CCTA and CTPA target kernels preserve frozen baselines", () => {
  for (const [scenario, baseline] of [["ccta", 588.6087], ["ctpa", 742.5214]]) {
    const result = simulate({ ...createDefaultInput(), scenario, evaluationId: scenario });
    assert.equal(TARGET_KERNELS[scenario].attenuation, 1);
    assert.equal(TARGET_KERNELS[scenario].delayS, 0);
    assert.ok(Math.abs(result.metrics.peakHu - baseline) < 1e-4, `${scenario} baseline drifted`);
  }
});

test("P6 property: target-kernel transfer never produces negative ROI concentration", () => {
  const result = simulate({ ...createDefaultInput(), scenario: "head_neck_cta", evaluationId: "head_neck_cta" });
  for (const point of result.points) assert.ok(point.roiMgMl >= 0, `negative concentration at ${point.tS}s`);
});
