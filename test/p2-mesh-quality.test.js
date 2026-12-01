import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the P2 mesh-quality module existed, so it
// initially failed on a missing module. It pins contract C (mesh-quality receipt).
import { MESH_QUALITY_RECEIPT_VERSION, MESH_QUALITY_THRESHOLDS, evaluateMeshQuality, meshQualityReport } from "../shared/mesh-quality.mjs";
import { buildCleanMesh } from "../shared/geometry-builders.mjs";

test("contract C: receipt version and hard gate thresholds are pinned", () => {
  assert.equal(MESH_QUALITY_RECEIPT_VERSION, "p2-mesh-receipt-v1");
  assert.equal(MESH_QUALITY_THRESHOLDS.maxNegativeVolumeCount, 0);
  assert.ok(MESH_QUALITY_THRESHOLDS.maxNonOrthogonalityDeg > 0);
  assert.ok(MESH_QUALITY_THRESHOLDS.maxSkewness > 0);
  assert.ok(MESH_QUALITY_THRESHOLDS.minVolumeMm3 > 0);
});

test("a clean watertight mesh passes the quality gate with zero negative volume", () => {
  for (const name of ["straight", "bifurcation", "stenosis_50", "stenosis_75", "aneurysm", "nozzle"]) {
    const mesh = buildCleanMesh(name);
    const report = meshQualityReport(mesh);
    assert.equal(report.negativeVolumeCount, 0, `${name}: negative volume`);
    assert.equal(report.watertight, true, `${name}: not watertight`);
    assert.equal(report.nonManifoldEdgeCount, 0, `${name}: non-manifold edges`);
    const gate = evaluateMeshQuality(report);
    assert.equal(gate.pass, true, `${name}: gate failed -> ${JSON.stringify(gate.failures)}`);
    assert.equal(gate.manualIntervention, false);
  }
});

test("an inverted (negative-volume) mesh is refused by the hard gate", () => {
  const mesh = buildCleanMesh("straight");
  // Flip every face to make the enclosed volume negative.
  mesh.faces = mesh.faces.map((f) => [f[0], f[2], f[1]]);
  const report = meshQualityReport(mesh);
  assert.equal(report.negativeVolumeCount, 1);
  const gate = evaluateMeshQuality(report);
  assert.equal(gate.pass, false);
  assert.ok(gate.failures.some((f) => f.metric === "negativeVolumeCount"));
});

test("a sliver-degenerate mesh fails the skewness gate", () => {
  const mesh = buildCleanMesh("straight");
  // Collapse a triangle to a near-zero-area sliver.
  mesh.vertices[mesh.faces[0][2]] = [...mesh.vertices[mesh.faces[0][1]]];
  const report = meshQualityReport(mesh);
  const gate = evaluateMeshQuality(report);
  assert.equal(gate.pass, false);
});

test("the quality report exposes every contract C field", () => {
  const report = meshQualityReport(buildCleanMesh("straight"));
  for (const field of ["negativeVolumeCount", "maxNonOrthogonalityDeg", "maxSkewness", "minVolumeMm3"]) {
    assert.ok(Number.isFinite(report[field]), `missing numeric field ${field}`);
  }
  assert.ok(report.maxNonOrthogonalityDeg >= 0 && report.maxNonOrthogonalityDeg <= 180);
  assert.ok(report.maxSkewness >= 0 && report.maxSkewness < 1);
});
