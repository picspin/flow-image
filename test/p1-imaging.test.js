import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before shared/imaging.mjs and
// shared/local-mixing.mjs existed, so it initially failed with
// ERR_MODULE_NOT_FOUND. It pins the P1 virtual-HU and local-mixing contract.
import {
  CALIBRATION_STATUS, CROSS_VENDOR_DEMO_CONDITION_IDS, EVALUATION_CONDITIONS,
  IMAGING_CONDITIONS, compareConditions, concentrationToHu, conditionNoiseStd,
  patientAttenuationFactor
} from "../shared/imaging.mjs";
import { SPECIES, computeLocalMixing, createSurrogateSeam } from "../shared/local-mixing.mjs";

test("cross-vendor demo pins exactly the four required conditions", () => {
  assert.deepEqual([...CROSS_VENDOR_DEMO_CONDITION_IDS], ["eid_wide_detector_120", "eid_wide_detector_80", "pcct_cdte_70", "pcct_deep_silicon_70"]);
  for (const id of CROSS_VENDOR_DEMO_CONDITION_IDS) assert.ok(IMAGING_CONDITIONS[id], `missing condition ${id}`);
  // One condition per (CT type x energy step): five detector types, so far more
  // than the seven the earlier merged-EID revision carried.
  assert.ok(Object.keys(IMAGING_CONDITIONS).length >= 20, "every CT type x energy pair is a condition");
});

test("virtual HU conversion is linear in local iodine concentration", () => {
  const imaging = IMAGING_CONDITIONS.eid_wide_detector_120;
  const one = concentrationToHu(1, imaging, { attenuation: 1 });
  const two = concentrationToHu(2, imaging, { attenuation: 1 });
  assert.ok(Math.abs(two - 2 * one) < 1e-12);
  assert.equal(one, imaging.huPerMgIMl);
});

test("condition noise is derived from the noise penalty, not a fixed constant", () => {
  const eid = IMAGING_CONDITIONS.eid_wide_detector_120;
  assert.equal(conditionNoiseStd(eid), eid.huPerMgIMl * eid.noisePenalty);
  const lowEnergy = IMAGING_CONDITIONS.pcct_cdte_40;
  const reference = IMAGING_CONDITIONS.pcct_cdte_70;
  assert.equal(conditionNoiseStd(lowEnergy), lowEnergy.huPerMgIMl * lowEnergy.noisePenalty);
  assert.ok(conditionNoiseStd(lowEnergy) > conditionNoiseStd(reference), "lower energy carries a larger noise penalty");
});

test("calibration records distinguish sourced estimates from explicit placeholders", () => {
  assert.equal(CALIBRATION_STATUS, "partially_sourced");
  const statuses = new Set(Object.values(IMAGING_CONDITIONS).map((imaging) => imaging.calibrationStatus));
  assert.ok(statuses.has("sourced_literature_estimate"));
  assert.ok(statuses.has("illustrative_placeholder"));
  for (const imaging of Object.values(IMAGING_CONDITIONS)) {
    assert.equal(imaging.validated, false, `${imaging.id}: sourced does not mean locally validated`);
    assert.ok(imaging.calibrationSource.length > 0);
  }
});

test("display/window fields stay out of ImagingCondition", () => {
  for (const imaging of Object.values(IMAGING_CONDITIONS)) {
    assert.equal("windowWidth" in imaging, false);
    assert.equal("windowLevel" in imaging, false);
  }
  assert.equal(EVALUATION_CONDITIONS.ccta.windowWidth, 800);
});

test("patient attenuation reduces HU for heavier patients on both detectors", () => {
  const lean = patientAttenuationFactor({ weightKg: 70, detectorType: "eid" });
  const heavyEid = patientAttenuationFactor({ weightKg: 120, detectorType: "eid" });
  const heavyPcct = patientAttenuationFactor({ weightKg: 120, detectorType: "pcct" });
  assert.equal(lean, 1);
  assert.ok(heavyEid < lean && heavyPcct < lean);
  assert.ok(heavyPcct > heavyEid, "PCCT loses less HU to body size than EID");
});

test("compareConditions yields one distinct HU curve per condition from one concentration curve", () => {
  const shared = Array.from({ length: 40 }, (_, i) => ({ tS: i * 0.5, mgIml: Math.max(0, Math.sin((i / 40) * Math.PI)) * 8 }));
  const comparison = compareConditions(shared, CROSS_VENDOR_DEMO_CONDITION_IDS, { attenuation: 1 });
  assert.equal(comparison.length, 4);
  const peaks = comparison.map((entry) => entry.peakHu);
  assert.equal(new Set(peaks.map((p) => p.toFixed(6))).size, 4, "each condition must give a distinct peak");
  for (const entry of comparison) {
    assert.ok(["sourced_literature_estimate", "illustrative_placeholder"].includes(entry.calibrationStatus));
    assert.ok(entry.cnrProxyAtPeak > 0);
    assert.equal(entry.curve.length, shared.length);
  }
  const byId = Object.fromEntries(comparison.map((entry) => [entry.imagingId, entry]));
  assert.ok(byId.eid_wide_detector_80.peakHu > byId.eid_wide_detector_120.peakHu, "80 kVp must enhance more than 120 kVp");
  assert.ok(byId.pcct_cdte_40 === undefined, "40 keV is not part of the four-curve demo");
});

test("local mixing stage consumes the AIF and returns ROI metrics + a reserved surrogate seam", () => {
  const aif = Array.from({ length: 60 }, (_, i) => ({ tS: i * 0.5, mgIml: i < 20 ? 6 : Math.max(0, 6 - (i - 20) * 0.4) }));
  const result = computeLocalMixing({ aif, geometry: "stenosis_50", species: SPECIES.passive });
  assert.equal(result.geometry.id, "stenosis_50");
  assert.equal(result.species, SPECIES.passive);
  assert.equal(result.points.length, aif.length);
  assert.ok(result.metrics.roiPeakMgMl > 0);
  // Robust broadening invariant: dispersion widens the curve (FWHM), which holds
  // for both broad (CCTA) and sharp falling-edge (CTPA) AIFs, unlike peak-time.
  assert.ok(result.metrics.fwhmBroadeningS > 0, "local mixing must broaden the ROI curve");
  assert.ok(result.metrics.roiPeakMgMl <= result.metrics.inletPeakMgMl);
  assert.throws(() => computeLocalMixing({ aif, geometry: "stenosis_50", species: SPECIES.variable_property }), /not implemented|reserved/i);

  const seam = createSurrogateSeam();
  assert.equal(seam.route, "undecided");
  assert.deepEqual([...seam.candidates].sort(), ["FNO", "GNN"]);
  assert.equal(seam.implemented, false);
});
