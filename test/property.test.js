import test from "node:test";
import assert from "node:assert/strict";
import { CATHETERS, EXTENSION_DEFAULT, clampFlowToPressure, hpPressurePsi, simulate } from "../shared/zero-d.mjs";

test("property: Poiseuille friction scales with inverse fourth catheter radius", () => {
  const common = { lengthM: 0.032, viscosityMpaS: 8, flowMlS: 5 };
  for (const [small, large] of [[0.55, 0.75], [0.75, 0.95]]) {
    const pSmall = hpPressurePsi({ ...common, innerDiameterMm: small });
    const pLarge = hpPressurePsi({ ...common, innerDiameterMm: large });
    const expectedRatio = (large / small) ** 4;
    assert.ok(Math.abs(pSmall / pLarge - expectedRatio) / expectedRatio < 1e-10);
  }
});

test("property: hard limiter never exceeds 300 psi across protocol grid", () => {
  for (const catheter of Object.values(CATHETERS)) {
    for (const viscosityMpaS of [3.5, 4.7, 7.5, 10, 12.6]) {
      for (const requestedFlowMlS of [1, 3, 5, 7, 10, 15]) {
        const result = clampFlowToPressure({ requestedFlowMlS, viscosityMpaS, densityKgM3: 1100, fluidKind: "contrast", catheter, extension: EXTENSION_DEFAULT });
        assert.ok(result.pressure.totalPsi <= 300.0001);
        assert.ok(result.effectiveFlowMlS <= requestedFlowMlS + 1e-12);
      }
    }
  }
});

test("property: additional saline cannot increase iodine mass", () => {
  for (const salineVolumeMl of [0, 10, 30, 50]) {
    const result = simulate({ salineVolumeMl });
    assert.equal(result.metrics.totalIodineG, 22.2);
  }
});

test("property: every point maintains nonnegative concentration and physical mixture state", () => {
  const result = simulate({ rateMlS: 6, contrastVolumeMl: 80, salineVolumeMl: 40 });
  for (const p of result.points) {
    assert.ok(p.aorticMgMl >= 0 && p.pulmonaryArteryMgMl >= 0 && p.roiMgMl >= 0);
    assert.ok(p.mixtureViscosityMpaS > 0 && p.mixtureDensityKgM3 > 0);
  }
});

test("property: 0D transport never creates iodine mass", () => {
  const result = simulate({ contrastVolumeMl: 60, salineVolumeMl: 30 });
  const compartmentMass = result.points.map((p) =>
    p.rightHeartMassMg + p.pulmonaryMassMg + p.leftHeartMassMg + p.aorticRootMassMg
  );
  const injectedMassMg = result.metrics.totalIodineG * 1000;
  assert.ok(Math.max(...compartmentMass) <= injectedMassMg + 1e-6);
});
