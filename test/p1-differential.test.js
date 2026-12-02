import test from "node:test";
import assert from "node:assert/strict";
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";
import { IMAGING_CONDITIONS, concentrationToHu, patientAttenuationFactor } from "../shared/imaging.mjs";
import { computeLocalMixing, localMixingToHu } from "../shared/local-mixing.mjs";

const IDENTITY_GEOMETRY = Object.freeze({
  id: "identity", label: "Identity (no local mixing)", kind: "identity",
  delayS: 0, dispersionS: 0, attenuation: 1, stenosisFraction: 0
});

function aifFromResult(result) {
  return result.points.map((point) => ({ tS: point.tS, mgIml: point.roiMgMl }));
}

test("differential: identity local geometry reproduces the 0D-only concentration curve exactly", () => {
  const result = simulate();
  const aif = aifFromResult(result);
  const mixing = computeLocalMixing({ aif, geometry: IDENTITY_GEOMETRY });
  for (let i = 0; i < aif.length; i += 1) {
    assert.ok(Math.abs(mixing.points[i].roiMgMl - aif[i].mgIml) < 1e-9, `point ${i} diverged`);
  }
});

test("differential: P1 HU chain with identity geometry equals the 0D-only HU", () => {
  for (const scenario of ["ccta", "ctpa"]) {
    const input = { ...createDefaultInput(), scenario, evaluationId: scenario };
    const baseline = simulate(input);
    const imaging = IMAGING_CONDITIONS[input.imagingId];
    const attenuation = patientAttenuationFactor({ weightKg: input.patient.weightKg, detectorType: imaging.detectorType });
    const chain = localMixingToHu({ aif: aifFromResult(baseline), geometry: IDENTITY_GEOMETRY, conditionIds: [input.imagingId], attenuation });
    assert.ok(Math.abs(chain.conditionCurves[0].peakHu - baseline.metrics.peakHu) < 1e-9, `${scenario}: P1 peak != 0D peak`);
  }
});

test("differential: a stenosis broadens the ROI peak and lowers it versus the 0D-only inlet", () => {
  const baseline = simulate();
  const aif = aifFromResult(baseline);
  const inletPeak = Math.max(...aif.map((point) => point.mgIml));
  const inletPeakTime = aif.find((point) => point.mgIml === inletPeak).tS;
  const mixing = computeLocalMixing({ aif, geometry: "stenosis_75" });
  assert.ok(mixing.metrics.roiPeakMgMl < inletPeak, "local mixing must attenuate the peak");
  assert.ok(mixing.metrics.fwhmBroadeningS > 0, "local dispersion must broaden the peak (FWHM)");
  assert.ok(mixing.metrics.roiPeakTimeS > inletPeakTime, "on the broad CCTA AIF the dispersed peak also shifts later");
  // Direction check against the 0D-only value at the same time index.
  const indexAtInletPeak = aif.findIndex((point) => point.tS === inletPeakTime);
  assert.ok(mixing.points[indexAtInletPeak].roiMgMl < baseline.points[indexAtInletPeak].roiMgMl);
});

test("differential: more severe stenosis disperses more than a milder one", () => {
  const aif = aifFromResult(simulate());
  const mild = computeLocalMixing({ aif, geometry: "stenosis_50" });
  const severe = computeLocalMixing({ aif, geometry: "stenosis_75" });
  assert.ok(severe.metrics.fwhmBroadeningS >= mild.metrics.fwhmBroadeningS);
  assert.ok(severe.metrics.roiPeakMgMl < mild.metrics.roiPeakMgMl);
});

test("differential: converting the same concentration under a higher-slope condition scales HU by the slope ratio", () => {
  const eid80 = IMAGING_CONDITIONS.eid_wide_detector_80;
  const eid120 = IMAGING_CONDITIONS.eid_wide_detector_120;
  const c = 5;
  const ratio = concentrationToHu(c, eid80) / concentrationToHu(c, eid120);
  assert.ok(Math.abs(ratio - eid80.huPerMgIMl / eid120.huPerMgIMl) < 1e-12);
});
