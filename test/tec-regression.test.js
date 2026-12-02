import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before shared/tec-reference-curves.mjs existed
// and before the 0D forward model was regressed against it, so this suite
// initially failed. It is the design doc's P0 literature gate:
// "0D 对文献曲线达峰时间误差 ≤2 s、峰值误差 ≤15%".
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";
import {
  TEC_REFERENCE_BY_SCENARIO, TEC_REFERENCE_CURVES, TEC_REFERENCE_TOLERANCE,
  getTecReferenceCurve, resampleSeries, seriesPeak
} from "../shared/tec-reference-curves.mjs";

function modelCurve(scenario) {
  const result = simulate({ ...createDefaultInput(), scenario, evaluationId: scenario });
  return { result, points: result.points.map((point) => [point.tS, point.roiMgMl]) };
}

test("at least two published bolus TEC/AIF curves are archived as the regression baseline", () => {
  assert.ok(TEC_REFERENCE_CURVES.length >= 2, "the design doc requires >= 2 digitized curves");
  for (const curve of TEC_REFERENCE_CURVES) {
    assert.ok(curve.points.length >= 15, `${curve.id}: a digitized curve needs a real shape`);
    assert.match(curve.source.doi, /^10\.\d{4,9}\//, `${curve.id}: needs a DOI`);
    assert.match(curve.source.pmid, /^\d{6,9}$/, `${curve.id}: needs a PMID`);
    assert.ok(curve.acquisition.rateMlS > 0 && curve.acquisition.agentMgIMl > 0);
    // Times strictly increase and concentrations are non-negative.
    for (let i = 1; i < curve.points.length; i += 1) {
      assert.ok(curve.points[i][0] > curve.points[i - 1][0], `${curve.id}: times must increase`);
      assert.ok(curve.points[i][1] >= 0, `${curve.id}: concentration must be non-negative`);
    }
  }
  assert.deepEqual(Object.keys(TEC_REFERENCE_BY_SCENARIO).sort(), ["ccta", "ctpa"]);
});

test("tolerances are recorded in the repo and match the design-doc P0 gate", () => {
  assert.equal(TEC_REFERENCE_TOLERANCE.peakTimeS, 2.0);
  assert.equal(TEC_REFERENCE_TOLERANCE.peakValueRel, 0.15);
  assert.ok(TEC_REFERENCE_TOLERANCE.curveShapeNrmse > TEC_REFERENCE_TOLERANCE.peakValueRel, "the whole-curve gate is looser than the peak gate");
});

test("regression: 0D time-to-peak is within 2 s of every published reference curve", () => {
  const failures = [];
  for (const [scenario, curveId] of Object.entries(TEC_REFERENCE_BY_SCENARIO)) {
    const reference = getTecReferenceCurve(curveId);
    const referencePeak = seriesPeak(reference.points);
    const model = modelCurve(scenario);
    const modelPeak = seriesPeak(model.points);
    const timeErrS = Math.abs(modelPeak.timeS - referencePeak.timeS);
    if (timeErrS > TEC_REFERENCE_TOLERANCE.peakTimeS) {
      failures.push(`${scenario}: model peak ${modelPeak.timeS.toFixed(2)} s vs reference ${referencePeak.timeS} s (err ${timeErrS.toFixed(2)} s)`);
    }
  }
  assert.deepEqual(failures, [], failures.join("\n"));
});

test("regression: 0D peak concentration is within 15% of every published reference curve", () => {
  const failures = [];
  for (const [scenario, curveId] of Object.entries(TEC_REFERENCE_BY_SCENARIO)) {
    const reference = getTecReferenceCurve(curveId);
    const referencePeak = seriesPeak(reference.points);
    const model = modelCurve(scenario);
    const modelPeak = seriesPeak(model.points);
    const relErr = Math.abs(modelPeak.value - referencePeak.value) / referencePeak.value;
    if (relErr > TEC_REFERENCE_TOLERANCE.peakValueRel) {
      failures.push(`${scenario}: model peak ${modelPeak.value.toFixed(2)} vs reference ${referencePeak.value.toFixed(2)} mgI/mL (${(relErr * 100).toFixed(1)}%)`);
    }
  }
  assert.deepEqual(failures, [], failures.join("\n"));
});

test("regression: whole-curve shape stays within the recorded NRMSE budget", () => {
  const failures = [];
  for (const [scenario, curveId] of Object.entries(TEC_REFERENCE_BY_SCENARIO)) {
    const reference = getTecReferenceCurve(curveId);
    const model = modelCurve(scenario);
    const times = reference.points.map(([tS]) => tS);
    const resampled = resampleSeries(model.points, times);
    let sumSq = 0;
    let sumRef = 0;
    for (let i = 0; i < times.length; i += 1) {
      const diff = resampled[i].value - reference.points[i][1];
      sumSq += diff * diff;
      sumRef += reference.points[i][1] ** 2;
    }
    const nrmse = Math.sqrt(sumSq / sumRef);
    if (nrmse > TEC_REFERENCE_TOLERANCE.curveShapeNrmse) {
      failures.push(`${scenario}: NRMSE ${nrmse.toFixed(3)} > ${TEC_REFERENCE_TOLERANCE.curveShapeNrmse}`);
    }
  }
  assert.deepEqual(failures, [], failures.join("\n"));
});

test("the reference gate is a real gate: a shifted curve fails it", () => {
  const reference = getTecReferenceCurve("ccta-aortic-root-370");
  const peak = seriesPeak(reference.points);
  const shifted = reference.points.map(([tS, v]) => [tS + 6, v]);
  assert.ok(Math.abs(seriesPeak(shifted).timeS - peak.timeS) > TEC_REFERENCE_TOLERANCE.peakTimeS, "a 6 s shift must exceed the gate");
  const inflated = reference.points.map(([tS, v]) => [tS, v * 1.5]);
  const relErr = Math.abs(seriesPeak(inflated).value - peak.value) / peak.value;
  assert.ok(relErr > TEC_REFERENCE_TOLERANCE.peakValueRel, "a 50% inflation must exceed the gate");
});
