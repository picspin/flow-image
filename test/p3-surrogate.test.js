import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before shared/surrogate.mjs existed, so this
// suite must fail with ERR_MODULE_NOT_FOUND until the module is implemented.
import {
  SURROGATE_VERSION, SURROGATE_GATE, SURROGATE_FEATURE_NAMES, SURROGATE_FEATURE_RANGES,
  buildTrainingSet, trainSurrogate, surrogatePredict, evaluateSurrogate, featuresFromInput,
  getDefaultSurrogate, measureInferenceMs
} from "../shared/surrogate.mjs";

test("the surrogate version, feature space, and gate are pinned", () => {
  assert.equal(SURROGATE_VERSION, "p3-surrogate-v1");
  assert.equal(SURROGATE_GATE.maxPeakRelErr, 0.10, "TEC peak error gate must be <= 10%");
  assert.equal(SURROGATE_GATE.maxInferenceMs, 100, "inference gate must be < 100 ms");
  assert.deepEqual(SURROGATE_FEATURE_NAMES, ["rateMlS", "contrastVolumeMl", "salineVolumeMl", "weightKg", "heightCm", "ageY", "heartRateBpm", "scenarioCcta"]);
  for (const name of SURROGATE_FEATURE_NAMES) {
    const range = SURROGATE_FEATURE_RANGES[name];
    assert.ok(range && Number.isFinite(range.min) && Number.isFinite(range.max) && range.max > range.min, `${name}: bad range`);
  }
});

test("featuresFromInput maps a 0D input to the interpretable feature vector", () => {
  const features = featuresFromInput({ rateMlS: 5, contrastVolumeMl: 60, salineVolumeMl: 30, scenario: "ccta", patient: { weightKg: 70, heightCm: 175, ageY: 60, heartRateBpm: 70 } });
  assert.equal(features.length, SURROGATE_FEATURE_NAMES.length);
  assert.ok(features.every((value) => Number.isFinite(value)));
  assert.equal(features.at(-1), 1, "ccta must encode scenarioCcta = 1");
});

test("the training set is deterministic", () => {
  const a = buildTrainingSet({ count: 40 });
  const b = buildTrainingSet({ count: 40 });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.features.length, 40);
  assert.equal(a.curves.length, 40);
  assert.equal(a.curves[0].length, a.times[0].length);
});

test("the surrogate meets the TEC peak-error gate (<=10%) on a held-out set", () => {
  const model = trainSurrogate({ trainingSet: buildTrainingSet({ count: 260 }) });
  const heldOut = buildTrainingSet({ count: 60, offset: 9000 });
  const evaluation = evaluateSurrogate(model, heldOut);
  assert.ok(evaluation.withinGate, `held-out peak error ${(evaluation.maxPeakRelErr * 100).toFixed(1)}% exceeds the 10% gate`);
  assert.ok(evaluation.maxPeakRelErr <= SURROGATE_GATE.maxPeakRelErr);
});

test("single-shot inference is well under the 100 ms gate", () => {
  const model = getDefaultSurrogate();
  const features = featuresFromInput({ rateMlS: 4, contrastVolumeMl: 55, salineVolumeMl: 25, scenario: "ctpa", patient: { weightKg: 80, heightCm: 172, ageY: 65, heartRateBpm: 78 } });
  const ms = measureInferenceMs(model, features, 200);
  assert.ok(ms < SURROGATE_GATE.maxInferenceMs, `inference took ${ms.toFixed(3)} ms`);
});

test("predictions carry a confidence interval that brackets the peak", () => {
  const model = getDefaultSurrogate();
  const features = featuresFromInput({ rateMlS: 5, contrastVolumeMl: 60, salineVolumeMl: 30, scenario: "ccta", patient: { weightKg: 70, heightCm: 175, ageY: 60, heartRateBpm: 70 } });
  const prediction = surrogatePredict(model, features);
  assert.ok(prediction.peakMgMl > 0);
  assert.ok(prediction.ci.highMgMl > prediction.ci.lowMgMl, "CI must have positive width");
  assert.ok(prediction.ci.lowMgMl <= prediction.peakMgMl && prediction.peakMgMl <= prediction.ci.highMgMl, "CI must bracket the peak");
  assert.ok(prediction.ci.stdMgMl > 0);
});

test("a query outside the training domain is flagged low-confidence, never silently extrapolated", () => {
  const model = getDefaultSurrogate();
  const inside = surrogatePredict(model, featuresFromInput({ rateMlS: 5, contrastVolumeMl: 60, salineVolumeMl: 30, scenario: "ccta", patient: { weightKg: 70, heightCm: 175, ageY: 60, heartRateBpm: 70 } }));
  assert.equal(inside.inDomain, true);
  const outside = surrogatePredict(model, featuresFromInput({ rateMlS: 40, contrastVolumeMl: 400, salineVolumeMl: 30, scenario: "ccta", patient: { weightKg: 300, heightCm: 175, ageY: 60, heartRateBpm: 70 } }));
  assert.equal(outside.inDomain, false, "out-of-range query must be flagged");
});

test("the surrogate report pins the gate, the held-out result, and the boundary", () => {
  const report = getDefaultSurrogate().report ?? null;
  assert.ok(report, "the default surrogate must carry a report");
  assert.equal(report.version, SURROGATE_VERSION);
  assert.equal(report.calibrationStatus, "illustrative_placeholder");
  assert.ok(report.heldOut.maxPeakRelErr <= SURROGATE_GATE.maxPeakRelErr);
  assert.match(report.boundary, /CFD/i);
  assert.match(report.boundary, /second compute layer/i);
});
