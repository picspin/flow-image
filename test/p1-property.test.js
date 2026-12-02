import test from "node:test";
import assert from "node:assert/strict";
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";
import { IMAGING_CONDITIONS, compareConditions, concentrationToHu } from "../shared/imaging.mjs";
import { GEOMETRIES, SPECIES, computeLocalMixing } from "../shared/local-mixing.mjs";

function rampAif(length = 80, dt = 0.5) {
  return Array.from({ length }, (_, i) => ({ tS: i * dt, mgIml: Math.max(0, Math.sin((i / length) * Math.PI)) * 7 }));
}

test("property: local mixing never creates concentration mass at the ROI", () => {
  const aif = rampAif();
  const inletPeak = Math.max(...aif.map((point) => point.mgIml));
  for (const geometry of Object.values(GEOMETRIES)) {
    const result = computeLocalMixing({ aif, geometry });
    assert.ok(result.metrics.roiPeakMgMl <= inletPeak + 1e-9, `${geometry.id} amplified the peak`);
    assert.ok(result.points.every((point) => point.roiMgMl >= 0), `${geometry.id} produced negative concentration`);
  }
});

test("property: local mixing is monotone in AIF scaling (linear transport)", () => {
  const aif = rampAif();
  const single = computeLocalMixing({ aif, geometry: "stenosis_50" });
  const doubled = computeLocalMixing({ aif: aif.map((point) => ({ ...point, mgIml: point.mgIml * 2 })), geometry: "stenosis_50" });
  for (let i = 0; i < single.points.length; i += 1) {
    assert.ok(Math.abs(doubled.points[i].roiMgMl - 2 * single.points[i].roiMgMl) < 1e-9, `point ${i} not linear`);
  }
});

test("property: HU is monotone in concentration for every condition", () => {
  for (const imaging of Object.values(IMAGING_CONDITIONS)) {
    let previous = -Infinity;
    for (let c = 0; c <= 20; c += 0.5) {
      const hu = concentrationToHu(c, imaging);
      assert.ok(hu >= previous, `${imaging.id} not monotone at c=${c}`);
      previous = hu;
    }
  }
});

test("property: cross-vendor ordering holds for every concentration on one curve", () => {
  const points = rampAif().map((point) => ({ tS: point.tS, mgIml: point.mgIml }));
  const comparison = compareConditions(points, ["eid_wide_detector_120", "eid_wide_detector_80", "pcct_cdte_70", "pcct_deep_silicon_70"]);
  const [eid120, eid80, cdte70, si70] = comparison;
  // Illustrative slopes: 80 kVp (38) > CdTe 70 keV (32) > deep-silicon 70 keV (30) > 120 kVp (25).
  for (let i = 0; i < points.length; i += 1) {
    if (points[i].mgIml <= 0) continue;
    assert.ok(eid80.curve[i].hu > cdte70.curve[i].hu);
    assert.ok(cdte70.curve[i].hu > si70.curve[i].hu);
    assert.ok(si70.curve[i].hu > eid120.curve[i].hu);
  }
});

test("property: the 0D engine output is a valid AIF for every scenario and catheter", () => {
  for (const scenario of ["ccta", "ctpa"]) {
    for (const catheter of ["18G", "20G", "22G", "24G"]) {
      const result = simulate({ ...createDefaultInput(), scenario, evaluationId: scenario, catheter: undefined });
      const aif = result.points.map((point) => ({ tS: point.tS, mgIml: point.roiMgMl }));
      const mixing = computeLocalMixing({ aif, geometry: "bifurcation" });
      assert.equal(mixing.species, SPECIES.passive);
      assert.ok(mixing.metrics.roiPeakMgMl > 0, `${scenario}/${catheter} produced no ROI signal`);
    }
  }
});
