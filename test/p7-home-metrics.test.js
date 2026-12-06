import test from "node:test";
import assert from "node:assert/strict";

// P7 item 6 red-first sentinels: the home right sidebar carries ten computed
// metrics, up from eight. SNR comes from the image-quality module and the
// injection-safety metric comes from the L1 pressure path — both already exist,
// this round surfaces them on the home card.
import { HOME_METRIC_IDS, HOME_METRIC_VERSION, homeMetrics } from "../shared/home-metrics.mjs";
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";
import { assessImageQuality } from "../shared/image-quality.mjs";
import { patientAttenuationFactor } from "../shared/imaging.mjs";

test("P7 home metrics: the registry is versioned and lists exactly ten metrics", () => {
  assert.match(HOME_METRIC_VERSION, /^home-metrics-v\d+$/);
  assert.equal(HOME_METRIC_IDS.length, 10, "the sidebar goes from eight to ten metrics");
  assert.equal(new Set(HOME_METRIC_IDS).size, 10, "metric ids must be unique");
});

test("P7 home metrics: the two additions are SNR and the injection-safety metric", () => {
  assert.ok(HOME_METRIC_IDS.includes("snr"), "SNR must be surfaced");
  assert.ok(HOME_METRIC_IDS.includes("injectionSafety"), "the injection-safety metric must be surfaced");
  // The original eight survive the change.
  for (const id of ["roiPeak", "timeToPeak", "targetWindow", "totalIodine", "effectiveRate", "systemPressure", "cnrProxy", "coCbv"]) {
    assert.ok(HOME_METRIC_IDS.includes(id), `${id} must survive the expansion`);
  }
});

test("P7 home metrics: every metric resolves to a localized label and a value", () => {
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" };
  const result = simulate(input);
  const attenuation = patientAttenuationFactor({ weightKg: input.patient.weightKg, detectorType: result.metadata.imaging.detectorType });
  const imageQuality = assessImageQuality({ peakHu: result.metrics.peakHu, imaging: result.metadata.imaging, evaluationId: "ccta", attenuation });
  const metrics = homeMetrics({ result, imageQuality });
  assert.equal(metrics.length, 10, "every registered metric must be produced");
  assert.deepEqual(metrics.map((metric) => metric.id), [...HOME_METRIC_IDS], "the order is the registry order");
  for (const metric of metrics) {
    assert.equal(typeof metric.labelKey, "string");
    assert.ok(metric.labelKey.length > 0, `${metric.id}: missing label key`);
    assert.ok(metric.value !== undefined && metric.value !== null, `${metric.id}: missing value`);
    assert.ok(["good", "warning", ""].includes(metric.tone), `${metric.id}: unknown tone ${metric.tone}`);
  }
});

test("P7 home metrics: the SNR metric reports the image-quality SNR and the safety metric the advisory risk", () => {
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" };
  const result = simulate(input);
  const attenuation = patientAttenuationFactor({ weightKg: input.patient.weightKg, detectorType: result.metadata.imaging.detectorType });
  const imageQuality = assessImageQuality({ peakHu: result.metrics.peakHu, imaging: result.metadata.imaging, evaluationId: "ccta", attenuation });
  const metrics = homeMetrics({ result, imageQuality });
  const snr = metrics.find((metric) => metric.id === "snr");
  assert.equal(snr.value, imageQuality.cnr, "SNR must come from the image-quality module");
  assert.equal(snr.tone, imageQuality.cnrPass ? "good" : "warning");
  const safety = metrics.find((metric) => metric.id === "injectionSafety");
  assert.equal(safety.value, result.metrics.injectionSafety.riskLevel, "the safety metric must report the advisory risk level");
  assert.equal(safety.advisory, true);
  assert.equal(safety.isDiagnosis, false);
});

test("P7 home metrics: a missing image-quality assessment degrades without inventing a number", () => {
  const result = simulate(createDefaultInput());
  const metrics = homeMetrics({ result, imageQuality: null });
  const snr = metrics.find((metric) => metric.id === "snr");
  assert.equal(snr.value, null, "without an assessment the SNR metric must be null rather than fabricated");
  assert.equal(snr.tone, "");
});
