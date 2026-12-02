import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before shared/test-bolus.mjs existed.
import {
  TEST_BOLUS_VERSION, TEST_BOLUS_PROTOCOL, fitTestBolus, predictMainBolus, calibrationReport
} from "../shared/test-bolus.mjs";

test("the test-bolus version and reference protocol are pinned", () => {
  assert.equal(TEST_BOLUS_VERSION, "p3-test-bolus-v1");
  assert.ok(TEST_BOLUS_PROTOCOL.volumeMl >= 10 && TEST_BOLUS_PROTOCOL.volumeMl <= 15, "clinical test bolus is 10-15 mL");
  assert.ok(TEST_BOLUS_PROTOCOL.rateMlS > 0);
});

test("fitting recovers patient parameters from a measured TEC", () => {
  const fit = fitTestBolus({ source: "synthetic_reference" });
  assert.ok(fit.ok, `fit failed: ${fit.reason ?? ""}`);
  assert.ok(Number.isFinite(fit.parameters.coLMin) && fit.parameters.coLMin > 0);
  assert.ok(Number.isFinite(fit.parameters.centralBloodVolumeMl) && fit.parameters.centralBloodVolumeMl > 0);
  assert.ok(Number.isFinite(fit.parameters.dispersionS) && fit.parameters.dispersionS >= 0);
  assert.ok(Number.isFinite(fit.residual.rmsMgMl));
  assert.ok(fit.residual.rmsMgMl >= 0);
});

test("the calibrated twin predicts the main bolus better than the uncalibrated baseline", () => {
  const prediction = predictMainBolus({ source: "synthetic_reference" });
  assert.ok(Number.isFinite(prediction.calibrated.peakTimeS));
  assert.ok(Number.isFinite(prediction.uncalibrated.peakTimeS));
  assert.ok(Number.isFinite(prediction.truth.peakTimeS));
  assert.ok(
    prediction.calibrated.peakTimeErrS <= prediction.uncalibrated.peakTimeErrS,
    `calibrated err ${prediction.calibrated.peakTimeErrS} must not exceed uncalibrated ${prediction.uncalibrated.peakTimeErrS}`
  );
});

test("the calibration report carries parameters, residuals, and the uncertainty note", () => {
  const report = calibrationReport();
  assert.equal(report.metadata.version, TEST_BOLUS_VERSION);
  assert.equal(report.metadata.calibrationStatus, "illustrative_placeholder");
  assert.ok(report.fit.parameters);
  assert.ok(report.prediction.calibrated);
  assert.ok(report.prediction.uncalibrated);
  assert.match(report.metadata.boundary, /literature|public/i);
});

test("the calibration report is deterministic", () => {
  assert.equal(JSON.stringify(calibrationReport()), JSON.stringify(calibrationReport()));
});

test("a malformed / empty measured curve is rejected rather than fitted blindly", () => {
  assert.throws(() => fitTestBolus({ measured: [] }), /curve|points|series/i);
  assert.throws(() => fitTestBolus({ measured: [{ tS: 0 }] }), /curve|points|series/i);
});
