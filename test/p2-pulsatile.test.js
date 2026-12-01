import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the P2 pulsatile module existed.
import { PULSATILE_WAVEFORM_VERSION, cardiacWaveform, pulsatilityIndex, timeAveragedQuantities, compareSteadyVsPulsatile, DEFAULT_HEART_RATE_BPM } from "../shared/pulsatile.mjs";
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";

test("the pulsatile waveform version and default heart rate are pinned", () => {
  assert.equal(PULSATILE_WAVEFORM_VERSION, "p2-pulsatile-v1");
  assert.equal(DEFAULT_HEART_RATE_BPM, 70);
});

test("the cardiac waveform integrates to the mean flow over one cycle", () => {
  const coLMin = 5;
  const meanFlowMlS = (coLMin * 1000) / 60;
  const waveform = cardiacWaveform({ heartRateBpm: 70, meanFlowMlS, durationS: 2 });
  const mean = waveform.samples.reduce((sum, s) => sum + s.flowMlS, 0) / waveform.samples.length;
  assert.ok(Math.abs(mean - meanFlowMlS) / meanFlowMlS < 0.03, `waveform mean ${mean.toFixed(3)} != target ${meanFlowMlS.toFixed(3)}`);
  assert.ok(waveform.samples.every((s) => s.flowMlS >= 0), "flow must never reverse in this lumped model");
});

test("the waveform is periodic at the cardiac period", () => {
  const waveform = cardiacWaveform({ heartRateBpm: 60, meanFlowMlS: 80, durationS: 3 });
  const period = 60 / 60;
  const a = waveform.samples.find((s) => Math.abs(s.tS - 0.1) < 1e-9)?.flowMlS;
  const b = waveform.samples.find((s) => Math.abs(s.tS - (0.1 + period)) < 1e-9)?.flowMlS;
  assert.ok(a != null && b != null && Math.abs(a - b) < 1e-9, "waveform must repeat each cardiac cycle");
});

test("pulsatility index is zero for steady flow and positive for pulsatile", () => {
  const steady = Array.from({ length: 20 }, (_, i) => ({ tS: i * 0.1, flowMlS: 80 }));
  assert.equal(pulsatilityIndex(steady), 0);
  const waveform = cardiacWaveform({ heartRateBpm: 70, meanFlowMlS: 80, durationS: 2 });
  assert.ok(pulsatilityIndex(waveform.samples) > 0.2, "physiological PI should be well above zero");
});

test("steady vs pulsatile differential: the time-averaged peak is preserved but the instantaneous peak is higher", () => {
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" };
  const comparison = compareSteadyVsPulsatile(input);
  assert.ok(comparison.pulsatile.instantaneousPeakHu > comparison.steady.instantaneousPeakHu, "pulsatile instantaneous peak must exceed steady");
  assert.ok(Math.abs(comparison.timeAveragedPeakRatio - 1) < 0.2, "time-averaged enhancement should track the steady case within 20%");
  assert.ok(comparison.wss.timeAveragedPa > 0, "WSS must be reported");
  assert.ok(comparison.pressureDrop.timeAveragedPsi > 0, "time-averaged pressure drop must be reported");
});

test("pulsatile results are deterministic", () => {
  const input = { ...createDefaultInput(), scenario: "ctpa", evaluationId: "ctpa" };
  const a = compareSteadyVsPulsatile(input);
  const b = compareSteadyVsPulsatile(input);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("time-averaged quantities reduce a waveform to mean/min/max", () => {
  const waveform = cardiacWaveform({ heartRateBpm: 70, meanFlowMlS: 90, durationS: 2 });
  const stats = timeAveragedQuantities(waveform.samples, "flowMlS");
  assert.ok(stats.mean > 0 && stats.min >= 0 && stats.max > stats.mean);
});
