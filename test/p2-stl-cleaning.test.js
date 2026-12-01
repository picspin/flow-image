import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the P2 STL cleaning pipeline existed.
import { cleanStl, runCleaningPipeline, CLEANING_STEPS } from "../shared/stl-cleaning.mjs";
import { buildCleanMesh, buildDirtyRegressionSet, injectHole } from "../shared/geometry-builders.mjs";
import { isWatertight, surfaceQualityReport, signedVolume } from "../shared/stl-io.mjs";

test("cleaning a clean mesh is idempotent (no faces invented or lost)", () => {
  for (const name of ["straight", "bifurcation", "stenosis_75", "aneurysm"]) {
    const clean = buildCleanMesh(name);
    const result = cleanStl(clean, { repair: false });
    assert.equal(result.mesh.faces.length, clean.faces.length, `${name}: face count changed`);
    assert.equal(isWatertight(result.mesh), true, `${name}: output not watertight`);
  }
});

test("the pipeline repairs every dirty case to watertight with the expected outcome", () => {
  const cases = buildDirtyRegressionSet();
  assert.ok(cases.length >= 10, `dirty regression set must hold >= 10 cases, saw ${cases.length}`);
  for (const testCase of cases) {
    const result = cleanStl(testCase.mesh, { repair: true });
    const report = surfaceQualityReport(result.mesh);
    assert.equal(report.watertight, true, `${testCase.id}: not watertight after cleaning`);
    assert.equal(report.nonManifoldEdgeCount, 0, `${testCase.id}: non-manifold edges remain`);
    assert.equal(report.degenerateFaceCount, 0, `${testCase.id}: degenerate faces remain`);
    assert.equal(report.componentCount, 1, `${testCase.id}: stray components remain`);
    assert.equal(report.invertedFaceCount, 0, `${testCase.id}: inverted faces remain`);
    if (testCase.expect.watertight) assert.equal(report.watertight, true);
  }
});

test("cleaning success rate over the regression set meets the >=90% gate", () => {
  const cases = buildDirtyRegressionSet();
  let ok = 0;
  for (const testCase of cases) {
    const report = surfaceQualityReport(cleanStl(testCase.mesh, { repair: true }).mesh);
    if (report.watertight && report.nonManifoldEdgeCount === 0 && report.degenerateFaceCount === 0 && report.invertedFaceCount === 0) ok += 1;
  }
  const rate = ok / cases.length;
  assert.ok(rate >= 0.9, `cleaning success rate ${(rate * 100).toFixed(0)}% below the 90% gate`);
});

test("the pipeline reports per-step counts and a bounded iteration count", () => {
  const { mesh } = injectHole(buildCleanMesh("straight"), { faceCount: 4 });
  const result = runCleaningPipeline(mesh, { maxIterations: 3 });
  assert.ok(Array.isArray(result.steps) && result.steps.length === CLEANING_STEPS.length);
  for (const step of result.steps) assert.equal(typeof step.name, "string");
  assert.ok(result.iterations >= 1 && result.iterations <= 3);
  assert.equal(result.receipt.manualIntervention, false);
});

test("the pipeline preserves enclosed volume within tolerance for a clean input", () => {
  const clean = buildCleanMesh("stenosis_75");
  const before = signedVolume(clean);
  const after = signedVolume(cleanStl(clean, { repair: false }).mesh);
  assert.ok(Math.abs(after - before) / Math.abs(before) < 1e-6, "cleaning changed the enclosed volume");
});

test("an unrepairable oversized hole is flagged for manual intervention, not silently passed", () => {
  const clean = buildCleanMesh("straight");
  const huge = { vertices: clean.vertices, faces: clean.faces.slice(0, Math.floor(clean.faces.length / 3)) };
  const result = runCleaningPipeline(huge, { maxIterations: 2, maxBoundaryEdges: 4 });
  assert.equal(result.receipt.manualIntervention, true);
  assert.equal(result.receipt.pass, false);
});
