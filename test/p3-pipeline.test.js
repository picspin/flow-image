import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before shared/p3-pipeline.mjs existed.
import { P3_REPORT_VERSION, buildP3Report, generateP3CaseLibrary } from "../shared/p3-pipeline.mjs";

test("the P3 report version is pinned and the report is deterministic", () => {
  assert.equal(P3_REPORT_VERSION, "p3-pipeline-v1");
  const a = buildP3Report();
  const b = buildP3Report();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("the P3 report carries every deliverable and keeps the calibration placeholder", () => {
  const report = buildP3Report();
  assert.equal(report.metadata.calibrationStatus, "illustrative_placeholder");
  assert.equal(report.metadata.reportVersion, P3_REPORT_VERSION);
  // 1. surrogate
  assert.ok(report.surrogate.heldOut.maxPeakRelErr <= 0.10, `surrogate peak err ${report.surrogate.heldOut.maxPeakRelErr}`);
  assert.ok(report.surrogate.inferenceMs < 100, `inference ${report.surrogate.inferenceMs} ms`);
  // 2. inverse optimization
  assert.ok(report.inverse.standardCaseSet.caseCount >= 6);
  assert.ok(report.inverse.standardCaseSet.hitRate > 0);
  // 3. test-bolus calibration
  assert.ok(report.calibration.fit.ok);
  assert.ok(report.calibration.prediction.calibrated.peakTimeErrS <= report.calibration.prediction.uncalibrated.peakTimeErrS);
  // 4. 3D field surrogate
  assert.equal(report.fieldSurrogate.families.length, 4);
  // 5. discrete OEM acquisition protocols (acquisition mode is a discrete factor)
  assert.equal(report.acquisition.version, "p3-acquisition-v1");
  assert.ok(report.acquisition.protocols.length >= 8, "expected >= 8 discrete OEM protocols");
  assert.ok(report.acquisition.modes.length >= 3);
  assert.ok(report.acquisition.modeContrast.peakHuRatio > 1, "R-R acquisition mode must change HU");
});

test("the P3 report states the boundary: 0D surrogate + FNO field surrogate are not the 3D CFD solve", () => {
  const report = buildP3Report();
  assert.match(report.metadata.boundary, /surrogate/i);
  assert.match(report.metadata.boundary, /3D CFD|second compute layer/i);
  assert.match(report.metadata.boundary, /discrete|kVp/i, "boundary must state the imaging condition is a discrete OEM protocol");
});

test("the P3 report pins the two surrogate routes (0D regression, 3D FNO+residual-U-Net)", () => {
  const report = buildP3Report();
  assert.equal(report.surrogate.route, "regression");
  assert.equal(report.fieldSurrogate.metadata.route, "FNO_plus_residual_unet");
});

test("the P3 case library is schema-valid and deterministic", () => {
  const a = generateP3CaseLibrary();
  const b = generateP3CaseLibrary();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.ok(a.length >= 4);
  for (const record of a) {
    assert.equal(record.calibrationStatus, "illustrative_placeholder");
    assert.ok(record.surrogatePeakMgMl > 0);
    assert.ok(record.inDomain === true || record.inDomain === false);
  }
});
