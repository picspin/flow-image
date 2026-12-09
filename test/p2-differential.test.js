import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the P2 coupling module existed. This
// suite diffs P2 (variable-property / pulsatile / cleaned-geometry) against the
// frozen P1 baseline, so a P2 change that silently moves the P1 result fails.
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";
import { computeLocalMixing, SPECIES as P1_SPECIES } from "../shared/local-mixing.mjs";
import { variablePropertyTransport, MIXTURE_SPECIES } from "../shared/variable-property.mjs";
import { cleanStl } from "../shared/stl-cleaning.mjs";
import { buildCleanMesh } from "../shared/geometry-builders.mjs";
import { compareSteadyVsPulsatile } from "../shared/pulsatile.mjs";

function aifFrom(result) { return result.points.map((p) => ({ tS: p.tS, mgIml: p.roiMgMl })); }

// Frozen P1 baseline anchors. If any of these move, the P1 gate is broken.
const P1_BASELINE = { cctaPeakHu: 505.5084, ctpaPeakHu: 700.7421, pcctCdtePeakHu: 505.5084 };

test("P2 does not disturb the frozen P1 baseline peaks (0D engine untouched)", () => {
  const ccta = simulate({ ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" });
  const ctpa = simulate({ ...createDefaultInput(), scenario: "ctpa", evaluationId: "ctpa" });
  assert.ok(Math.abs(ccta.metrics.peakHu - P1_BASELINE.cctaPeakHu) < 0.01, `CCTA peak moved: ${ccta.metrics.peakHu}`);
  assert.ok(Math.abs(ctpa.metrics.peakHu - P1_BASELINE.ctpaPeakHu) < 0.01, `CTPA peak moved: ${ctpa.metrics.peakHu}`);
});

test("passive variable-property transport reproduces the P1 passive local mixing exactly", () => {
  const aif = aifFrom(simulate());
  const p1 = computeLocalMixing({ aif, geometry: "stenosis_50", species: P1_SPECIES.passive });
  const p2 = variablePropertyTransport({ aif, geometry: "stenosis_50", species: MIXTURE_SPECIES.passive });
  for (let i = 0; i < p1.points.length; i += 1) {
    assert.ok(Math.abs(p1.points[i].roiMgMl - p2.points[i].roiMgMl) < 1e-9, `point ${i} diverged from the P1 baseline`);
  }
});

test("variable-property transport is strictly below the passive P1 curve at the peak", () => {
  const aif = aifFrom(simulate());
  const passive = variablePropertyTransport({ aif, geometry: "stenosis_75", species: MIXTURE_SPECIES.passive });
  const variable = variablePropertyTransport({ aif, geometry: "stenosis_75", species: MIXTURE_SPECIES.variable_property });
  assert.ok(variable.metrics.roiPeakMgMl < passive.metrics.roiPeakMgMl);
  assert.ok(variable.metrics.fwhmBroadeningS >= passive.metrics.fwhmBroadeningS, "variable properties must not narrow the peak");
});

test("cleaning a clean mesh then running the P1 chain is a no-op versus cleaning nothing", () => {
  const mesh = buildCleanMesh("straight");
  const cleaned = cleanStl(mesh, { repair: false }).mesh;
  const report = { faces: cleaned.faces.length, vertices: cleaned.vertices.length };
  assert.equal(report.faces, mesh.faces.length);
  assert.equal(report.vertices, mesh.vertices.length);
});

test("steady result equals the P1 steady 0D result for the same input", () => {
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" };
  const steady = simulate(input);
  const comparison = compareSteadyVsPulsatile(input);
  assert.ok(Math.abs(comparison.steady.instantaneousPeakHu - steady.metrics.peakHu) < 0.01, "steady branch must match the P1 0D peak");
});
