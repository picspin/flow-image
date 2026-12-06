import test from "node:test";
import assert from "node:assert/strict";

// Red-first sentinels for the SNR / noise layer: HU alone is not a protocol
// recommendation, so low-kVp EID-CT must be penalized for its higher noise.
import {
  ANATOMY_WINDOWS, assessImageQuality, estimateNoiseHu, rankImagingConditions
} from "../shared/image-quality.mjs";
import { CONTRAST_VOLUME_STEP_ML, createDefaultInput, isContrastVolumeStep, optimizeProtocol, simulate } from "../shared/zero-d.mjs";
import { IMAGING_CONDITIONS } from "../shared/imaging.mjs";

test("noise: low-kVp EID-CT carries more estimated noise than the 120 kVp reference", () => {
  const noise80 = estimateNoiseHu({ imaging: "eid_wide_detector_80" });
  const noise120 = estimateNoiseHu({ imaging: "eid_wide_detector_120" });
  assert.ok(noise80 > noise120, `80 kVp noise ${noise80} must exceed 120 kVp noise ${noise120}`);
  const pcct = estimateNoiseHu({ imaging: "pcct_cdte_70" });
  assert.ok(pcct < noise80, "PCCT must not be noisier than the low-kVp EID setting");
});

test("noise: a heavier patient raises estimated noise at the same condition", () => {
  const lean = estimateNoiseHu({ imaging: "eid_wide_detector_80", attenuation: 0.9 });
  const heavy = estimateNoiseHu({ imaging: "eid_wide_detector_80", attenuation: 0.7 });
  assert.ok(heavy > lean, "lower attenuation (larger body) must increase estimated noise");
});

test("assessment: CNR, HU fit, and noise gates are reported per anatomy window", () => {
  for (const evaluationId of ["ccta", "ctpa"]) {
    const window = ANATOMY_WINDOWS[evaluationId];
    const assessment = assessImageQuality({ peakHu: window.targetHu + 50, imaging: "pcct_cdte_70", evaluationId });
    assert.equal(assessment.anatomy, evaluationId);
    assert.ok(assessment.cnr > 0 && assessment.noiseHu > 0);
    assert.equal(assessment.pass, assessment.huPass && assessment.cnrPass && assessment.noisePass);
    assert.equal(assessment.huPass, true, "a peak above target must pass the HU gate");
  }
  // A peak below target fails the HU gate even when CNR is high.
  const low = assessImageQuality({ peakHu: 10, imaging: "pcct_cdte_70", evaluationId: "ccta" });
  assert.equal(low.huPass, false);
  assert.equal(low.pass, false);
});

test("ranking: every registered condition is scored and suitable ones rank above unsuitable", () => {
  const rows = rankImagingConditions({ peakRoiMgMl: 3.5, evaluationId: "ccta", weightKg: 70 });
  assert.equal(rows.length, Object.keys(IMAGING_CONDITIONS).length, "every registered condition must be scored");
  const firstFail = rows.findIndex((row) => !row.pass);
  const lastPass = rows.map((row) => row.pass).lastIndexOf(true);
  if (firstFail !== -1 && lastPass !== -1) assert.ok(lastPass < firstFail, "passing conditions must rank above failing ones");
  for (const row of rows) assert.ok(Number.isFinite(row.noiseHu) && Number.isFinite(row.cnr));
});

test("dose: contrast volume steps in 1 mL increments and the engine honors the rule", () => {
  assert.equal(CONTRAST_VOLUME_STEP_ML, 1);
  for (const volume of [20, 25, 60, 61, 90]) assert.equal(isContrastVolumeStep(volume), true, `${volume} must be a valid step`);
  for (const volume of [21.5, 63.25, 97.5]) assert.equal(isContrastVolumeStep(volume), false, `${volume} must be rejected`);
  const result = simulate({ ...createDefaultInput(), contrastVolumeMl: 65 });
  assert.equal(result.input.contrastVolumeMl, 65);
  assert.throws(() => simulate({ ...createDefaultInput(), contrastVolumeMl: 21.5 }), /contrastVolumeMl must be an integer/);
  assert.equal(isContrastVolumeStep(91), false, "the UI and inverse-search dose boundary must stop at 90 mL");
});

test("dose: the default protocol and the inverse grid both sit on the 1 mL ladder", () => {
  assert.equal(isContrastVolumeStep(createDefaultInput().contrastVolumeMl), true);
  // The inverse optimizer must not propose an off-ladder volume.
  const proposal = optimizeProtocol({ ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" }, { targetHu: 350, minimumPlatformS: 4 });
  assert.ok(isContrastVolumeStep(proposal.result.input.contrastVolumeMl), "the inverse grid must land on the 1 mL ladder");
  const results = rankImagingConditions({ peakRoiMgMl: 2.5, evaluationId: "ctpa", weightKg: 85 });
  assert.ok(results.length > 0);
});
