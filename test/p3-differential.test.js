import test from "node:test";
import assert from "node:assert/strict";

import { simulate, createDefaultInput } from "../shared/zero-d.mjs";
import { buildCrossVendorDemo, fixedDemoInput } from "../shared/cross-vendor-demo.mjs";
import { buildP2Report } from "../shared/p2-pipeline.mjs";
import { getDefaultSurrogate, surrogatePredict, featuresFromInput } from "../shared/surrogate.mjs";

// Re-pinned after the approved TBW default + Bae/Guyton L1 CO change. Any
// later P3 work must preserve these authoritative 0D baselines.
const FROZEN = { cctaPeakHu: 505.5084, ctpaPeakHu: 700.7421 };

test("P3 does not disturb the frozen 0D baseline (P1/P2 regression)", () => {
  const base = createDefaultInput();
  const ccta = simulate({ ...base, scenario: "ccta", evaluationId: "ccta" });
  const ctpa = simulate({ ...base, scenario: "ctpa", evaluationId: "ctpa" });
  assert.equal(ccta.metrics.peakHu.toFixed(4), FROZEN.cctaPeakHu.toFixed(4));
  assert.equal(ctpa.metrics.peakHu.toFixed(4), FROZEN.ctpaPeakHu.toFixed(4));
});

test("P3 does not disturb the frozen P2 report numbers", () => {
  const report = buildP2Report({ geometry: "stenosis_75" });
  assert.equal(report.metadata.calibrationStatus, "partially_sourced");
  assert.equal(report.regression.successRate, 1);
  assert.equal(report.regression.negativeVolumeTotal, 0);
  // Cross-vendor demo peaks are pinned (four distinct conditions, one curve).
  const demo = buildCrossVendorDemo();
  assert.equal(demo.table.find((r) => r.imagingId === "pcct_cdte_70").peakHu.toFixed(4), FROZEN.cctaPeakHu.toFixed(4));
});

test("differential: the surrogate approximates the 0D forward peak, and the forward model stays authoritative", () => {
  // Same case through two paths: the 0D forward model (authoritative) and the
  // surrogate (fast inner-search approximation). They must agree in magnitude,
  // and the surrogate must never be claimed as exact.
  const input = fixedDemoInput({ scenario: "ccta", evaluationId: "ccta" });
  const forward = simulate(input);
  const features = featuresFromInput(input);
  const prediction = surrogatePredict(getDefaultSurrogate(), features);
  const relErr = Math.abs(prediction.peakMgMl - forward.metrics.peakRoiMgMl) / forward.metrics.peakRoiMgMl;
  assert.ok(relErr < 0.25, `surrogate/0D differential ${(relErr * 100).toFixed(1)}% too large`);
  assert.equal(prediction.authoritative, false, "surrogate must not present itself as authoritative");
});

test("differential: the 3D field surrogate is a distinct layer from the 0D surrogate and both stay labeled", () => {
  const zeroD = getDefaultSurrogate();
  assert.equal(zeroD.route, "regression");
  assert.equal(zeroD.report.calibrationStatus, "partially_sourced");
  // The 0D surrogate does not output 3D fields; that is the FNO/hybrid layer's job.
  const prediction = surrogatePredict(zeroD, featuresFromInput(fixedDemoInput()));
  assert.equal(prediction.field, undefined, "0D surrogate must not emit a 3D field");
});
