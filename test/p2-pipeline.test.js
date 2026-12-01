import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the P2 pipeline orchestrator existed.
import { P2_REPORT_VERSION, buildP2Report, cleanGeometry, runRegressionSet, generateP2CaseLibrary } from "../shared/p2-pipeline.mjs";

test("the P2 report version is pinned and the report is deterministic", () => {
  assert.equal(P2_REPORT_VERSION, "p2-pipeline-v1");
  const a = buildP2Report();
  const b = buildP2Report();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("the P2 report carries every deliverable and keeps the calibration placeholder", () => {
  const report = buildP2Report();
  assert.equal(report.metadata.calibrationStatus, "illustrative_placeholder");
  assert.equal(report.bodydonor.ok, true);
  assert.equal(report.cleaning.receipt.negativeVolumeCount, 0);
  assert.ok(report.regression.successRate >= 0.9, `regression success rate ${report.regression.successRate}`);
  assert.equal(report.regression.negativeVolumeTotal, 0, "hard gate: zero negative volume");
  assert.ok(report.variableProperty.variablePeakMgMl < report.variableProperty.passivePeakMgMl);
  assert.equal(report.stratification.richLayerBelow, true);
  assert.ok(report.pulsatile.pulsatilityIndex > 0);
  assert.ok(report.nozzle.pressureDropPsi > 0);
  assert.equal(report.nozzle.anchor, "fda_nozzle_public_benchmark");
});

test("the P2 report states the boundary against the containerized 3D solve", () => {
  const report = buildP2Report();
  assert.match(report.metadata.boundary, /3D CFD/);
  assert.match(report.metadata.boundary, /second compute layer/);
});

test("cleanGeometry returns a passing contract C receipt for every clean geometry", () => {
  for (const geometry of ["straight", "bifurcation", "stenosis_50", "stenosis_75", "aneurysm", "nozzle"]) {
    const { receipt } = cleanGeometry(geometry);
    assert.equal(receipt.pass, true, `${geometry}: receipt did not pass`);
    assert.equal(receipt.negativeVolumeCount, 0, `${geometry}: negative volume`);
    assert.equal(receipt.manualIntervention, false, `${geometry}: flagged for manual intervention`);
  }
});

test("the regression runner reports the >=90% gate and zero negative volume", () => {
  const regression = runRegressionSet();
  assert.ok(regression.caseCount >= 10);
  assert.ok(regression.successRate >= 0.9);
  assert.equal(regression.negativeVolumeTotal, 0);
});

test("the P2 case library is schema-valid and deterministic", () => {
  const a = generateP2CaseLibrary();
  const b = generateP2CaseLibrary();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.length, 6);
  for (const record of a) {
    assert.equal(record.calibrationStatus, "illustrative_placeholder");
    assert.equal(record.receipt.negativeVolumeCount, 0);
  }
});
