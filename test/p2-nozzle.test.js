import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the P2 nozzle anchor module existed.
import { FDA_NOZZLE_REFERENCE, nozzleAnchorReport, contractionPressureDropPsi, jetLengthEstimate } from "../shared/nozzle-anchor.mjs";
import { buildCleanMesh } from "../shared/geometry-builders.mjs";

test("the FDA-nozzle reference is documented as a public-benchmark anchor, not a fitted value", () => {
  assert.equal(FDA_NOZZLE_REFERENCE.source, "public_benchmark");
  assert.ok(FDA_NOZZLE_REFERENCE.referenceRange.low < FDA_NOZZLE_REFERENCE.referenceRange.high);
  assert.ok(FDA_NOZZLE_REFERENCE.throatDiameterMm > 0);
});

test("contraction pressure drop follows the Bernoulli + local-loss form and is positive", () => {
  const drop = contractionPressureDropPsi({ inletDiameterMm: 12, throatDiameterMm: 4, flowMlS: 20, densityKgM3: 1060, lossCoefficient: 0.2 });
  assert.ok(drop > 0);
  // Dropping the flow to a quarter must drop the (v^2) pressure by ~16x.
  const quarter = contractionPressureDropPsi({ inletDiameterMm: 12, throatDiameterMm: 4, flowMlS: 5, densityKgM3: 1060, lossCoefficient: 0.2 });
  assert.ok(Math.abs(drop / quarter - 16) < 1.5, "pressure drop must scale with flow squared");
});

test("the nozzle anchor report compares the model to the public reference range", () => {
  const mesh = buildCleanMesh("nozzle");
  const report = nozzleAnchorReport({ mesh, flowMlS: 25, densityKgM3: 1060 });
  assert.equal(report.anchor, "fda_nozzle_public_benchmark");
  assert.ok(report.pressureDropPsi > 0);
  assert.ok(Number.isFinite(report.jetLengthMm));
  assert.ok(["within", "outside"].includes(report.referenceVerdict));
  assert.ok(typeof report.note === "string" && report.note.length > 0);
});

test("the nozzle geometry has the expected throat-to-inlet contraction", () => {
  const mesh = buildCleanMesh("nozzle");
  const radii = mesh.vertices.map((v) => Math.hypot(v[0], v[1]));
  assert.ok(Math.min(...radii) < Math.max(...radii) * 0.5, "nozzle must contract substantially");
});

test("jet length grows with flow rate", () => {
  const low = jetLengthEstimate({ throatDiameterMm: 4, flowMlS: 10, densityKgM3: 1060, viscosityMpaS: 3.5 });
  const high = jetLengthEstimate({ throatDiameterMm: 4, flowMlS: 30, densityKgM3: 1060, viscosityMpaS: 3.5 });
  assert.ok(high > low);
});
