import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// P5 verify-loop sentinels. These were intentionally written before the
// container contract and real-CFD receipt implementation.
import {
  CFD_CONTAINER_VERSION,
  CFD_ACCEPTANCE,
  CFD_REFERENCE_CASE_ID,
  buildContainerCommand,
  buildReferenceCase,
  compareCfdRuns,
  evaluateAifCoupling,
  evaluateCfdMeshReceipt,
  evaluateSolverConvergence,
  fieldSurrogateTrainingSeam,
  loadReferenceRun,
  readCfdTec,
  readInletTable,
  evaluateInletTableCoupling,
  runReferenceCase,
  validateContainerBuildReceipt
} from "../shared/cfd-reference.mjs";
import "../shared/cfd-reference-node.mjs";

test("P5 container contract is pinned, one-command, and arm64-native", () => {
  assert.equal(CFD_CONTAINER_VERSION, "p5-cfd-container-v1");
  const command = buildContainerCommand();
  assert.match(command, /docker build --platform/);
  assert.match(command, /linux\/arm64/);
  assert.match(command, /opencfd\/openfoam-default:2412/);
  const receipt = validateContainerBuildReceipt({
    image: "flowline-cfd:p5",
    platform: "linux/arm64",
    buildCommand: command,
    status: "built"
  });
  assert.equal(receipt.pass, true);
  assert.equal(validateContainerBuildReceipt({ ...receipt, status: "failed" }).pass, false, "build failure must fail before a solve starts");
});

test("P5 straight-tube mesh receipt preserves P2 hard gate", () => {
  const result = buildReferenceCase();
  assert.equal(result.mesh.geometry, "straight");
  assert.equal(result.mesh.receipt.negativeVolumeCount, 0);
  assert.equal(result.mesh.gate.pass, true);
  assert.equal(evaluateCfdMeshReceipt(result.mesh.receipt).pass, true);
  const negative = evaluateCfdMeshReceipt({ ...result.mesh.receipt, negativeVolumeCount: 1 });
  assert.equal(negative.pass, false);
  assert.equal(negative.hardFailure, true, "negative volume must remain an absolute zero-tolerance gate");
});

test("P5 solver non-convergence has a failing gate", () => {
  const result = buildReferenceCase();
  assert.equal(result.solver.converged, true);
  assert.equal(evaluateSolverConvergence(result.solver).pass, true);
  const bad = evaluateSolverConvergence({ ...result.solver, converged: false, finalResidual: 1e-2 });
  assert.equal(bad.pass, false);
});

test("P5 reference TEC receipt couples to 0D AIF without time misalignment", () => {
  const result = buildReferenceCase();
  const gate = evaluateAifCoupling(result.coupling);
  assert.equal(gate.pass, true);
  assert.ok(gate.peakTimeErrorS <= CFD_ACCEPTANCE.cfdTo0dPeakTimeS);
  const shifted = evaluateAifCoupling({ ...result.coupling, timeOffsetS: 3 });
  assert.equal(shifted.pass, false, "a 3 s coupling shift must fail the 2 s gate");
  assert.ok(result.tec.points.length > 20, "reference case must expose a real-field TEC receipt");
  assert.ok(result.tec.cfdPeak.value > 0 && result.tec.aifPeak.value > 0);
});

test("P5 two runs reproduce peak HU within one percent", () => {
  const a = runReferenceCase();
  const b = runReferenceCase();
  const comparison = compareCfdRuns(a, b);
  assert.equal(comparison.pass, true);
  assert.ok(comparison.peakHuRelativeDifference <= CFD_ACCEPTANCE.reproduciblePeakHuRel);
});

test("P5 real-field surrogate seam is explicit and analytic comparison is reported", () => {
  const result = buildReferenceCase();
  const seam = fieldSurrogateTrainingSeam(result);
  assert.equal(seam.realFieldDataset.available, true);
  assert.match(seam.realFieldDataset.source, /^p5_straight_tube_(openfoam_receipt|fixture)$/);
  assert.equal(seam.comparison.uncorrectedPeakError >= 0, true);
  assert.equal(seam.comparison.amplitudeCorrectedPeakError >= 0, true);
  assert.equal(seam.comparison.inSample, true, "the seam must be labeled in-sample, not a generalisation result");
  assert.ok(seam.comparison.amplitudeCorrectedPeakError <= seam.comparison.uncorrectedPeakError, "amplitude calibration must not worsen peak error");
});

test("P5 keeps the frozen P1/P2 HU baselines untouched", () => {
  const result = buildReferenceCase();
  assert.equal(result.regression.p1PcctCdte70PeakHu, 573.4045);
  assert.equal(result.regression.p1Eid80PeakHu, 701.6541);
  assert.equal(result.id, CFD_REFERENCE_CASE_ID);
});

test("P5 real receipt requires finite mesh and solver evidence", () => {
  const result = buildReferenceCase();
  assert.equal(result.mesh.receipt.nonManifoldEdgeCount, 0);
  assert.ok(Number.isFinite(result.mesh.receipt.maxNonOrthogonalityDeg));
  assert.ok(Number.isFinite(result.mesh.receipt.minVolumeMm3));
  assert.ok(Number.isFinite(result.solver.finalResidual));
  assert.ok(result.solver.iterations > 0, "real receipt must report solver time steps, not TEC samples");
  assert.equal(evaluateSolverConvergence({ ...result.solver, finalResidual: undefined, converged: true }).pass, false, "missing residual must fail");
});

test("P5 promoted browser artifacts are byte-identical copies of the validated container receipts", () => {
  const root = new URL("../", import.meta.url);
  const pairs = [
    ["container/p5/case/0/inlet-aif.table", "web/p5/inlet-aif.table"],
    ["container/p5/reference-run/receipt.json", "web/p5/receipt.json"],
    ["container/p5/reference-run/cfd-tec.csv", "web/p5/cfd-tec.csv"],
    ["container/p5/reference-run-2/receipt.json", "web/p5/receipt-run2.json"]
  ];
  for (const [containerPath, webPath] of pairs) {
    assert.equal(readFileSync(fileURLToPath(new URL(containerPath, root)), "utf8"), readFileSync(fileURLToPath(new URL(webPath, root)), "utf8"), `${webPath} must be promoted from ${containerPath}`);
  }
});

test("P5 committed inlet table matches the CCTA 0D AIF", () => {
  const result = buildReferenceCase();
  const run = loadReferenceRun();
  if (!run.real) return;
  const table = readInletTable(run.inletTable);
  const aif = result.tec.points.map((point) => ({ timeS: point.timeS, aifMgIml: point.aifMgIml }));
  const check = evaluateInletTableCoupling(aif, table);
  assert.equal(check.verified, true);
  assert.equal(check.failures.length, 0);
  assert.ok(check.maxAbsDiffMgIml <= 1e-3);
  assert.equal(result.coupling.inletTableVerified, true);
});

test("P5 consumes the committed real container run when present, never passing off a fixture as CFD", () => {
  const run = loadReferenceRun();
  const result = buildReferenceCase();
  assert.equal(result.provenance.real, run.real);
  if (run.real) {
    assert.equal(result.mesh.receipt.mesher, "blockMesh");
    assert.ok(result.solver.executionTimeS > 0, "real receipt must carry the OpenFOAM execution time");
    assert.ok(Number.isFinite(result.mesh.receipt.maxNonOrthogonalityDeg));
  } else {
    assert.equal(result.provenance.fallback, true);
  }
});
