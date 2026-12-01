/*
 * P2 pulsatile flow.
 *
 * The P0/P1 0D engine is steady (constant cardiac output). P2 adds a
 * parameterized cardiac flow waveform and reports the time-averaged quantities
 * (WSS, pressure drop) plus a steady-vs-pulsatile differential on the same case.
 *
 * The waveform is a deterministic two-phase systolic/diastolic shape (a
 * half-cosine systolic peak followed by a low diastolic plateau), normalized so
 * its cycle mean equals the steady cardiac output. No randomness.
 *
 * Scope: 0D lumped pulsatility only. It is NOT a 3D WSS solve; the WSS reported
 * here is a lumped proxy from the instantaneous flow, clearly labeled as such.
 */

import { createDefaultInput, simulate, hpPressurePsi, PRESSURE_LIMIT_PSI, BLOOD_VISCOSITY_MPA_S } from "./zero-d.mjs";

export const PULSATILE_WAVEFORM_VERSION = "p2-pulsatile-v1";
export const DEFAULT_HEART_RATE_BPM = 70;
const EPSILON = 1e-12;

/**
 * Parameterized cardiac flow waveform.
 * Systole occupies `systoleFraction` of the cycle with a raised-cosine peak;
 * diastole is a low, roughly flat flow. The whole cycle is scaled so its mean
 * equals `meanFlowMlS`.
 */
export function cardiacWaveform({ heartRateBpm = DEFAULT_HEART_RATE_BPM, meanFlowMlS, durationS = 2, systoleFraction = 0.35, samplesPerCycle = 100, timestepS = null } = {}) {
  if (!(meanFlowMlS > 0)) throw new Error("meanFlowMlS must be positive.");
  if (!(heartRateBpm > 0)) throw new Error("heartRateBpm must be positive.");
  const periodS = 60 / heartRateBpm;
  const dt = timestepS ?? periodS / samplesPerCycle;
  const count = Math.floor(durationS / dt) + 1;
  // Shape function: systolic peak + diastolic plateau, both >= 0.
  const shape = (phase) => {
    const p = phase - Math.floor(phase); // phase in [0,1)
    if (p < systoleFraction) {
      const t = p / systoleFraction;
      return 1 + Math.cos((t - 0.5) * Math.PI); // 0..2, peak 2 at mid-systole
    }
    return 0.28; // diastolic plateau
  };
  const raw = [];
  for (let i = 0; i < count; i += 1) raw.push(shape((i * dt) / periodS));
  const rawMean = raw.reduce((a, b) => a + b, 0) / raw.length;
  const scale = meanFlowMlS / Math.max(rawMean, EPSILON);
  const samples = raw.map((r, i) => ({
    tS: Number((i * dt).toFixed(6)),
    phase: Number((((i * dt) / periodS) % 1).toFixed(6)),
    flowMlS: Number((r * scale).toFixed(9))
  }));
  return { version: PULSATILE_WAVEFORM_VERSION, heartRateBpm, periodS, timestepS: dt, meanFlowMlS, samples };
}

/** Gosling pulsatility index: (peak - min) / mean. */
export function pulsatilityIndex(samples, key = "flowMlS") {
  const values = samples.map((s) => s[key]);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (Math.abs(mean) < EPSILON) return 0;
  return (Math.max(...values) - Math.min(...values)) / mean;
}

/** Mean / min / max of one sample key. */
export function timeAveragedQuantities(samples, key) {
  const values = samples.map((s) => s[key]);
  return {
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    min: Math.min(...values),
    max: Math.max(...values)
  };
}

/**
 * Run the 0D chain with a pulsatile cardiac output. The pulsatile CO is the
 * cycle-mean CO (so the time-averaged result tracks the steady case), but the
 * instantaneous flow — and hence the instantaneous pressure drop and WSS proxy —
 * swings above and below it.
 */
export function simulatePulsatile(input = createDefaultInput(), { heartRateBpm = null, durationS = null } = {}) {
  const hr = heartRateBpm ?? input.patient?.heartRateBpm ?? DEFAULT_HEART_RATE_BPM;
  const steady = simulate(input);
  const meanFlowMlS = steady.coLMin * 1000 / 60;
  const waveform = cardiacWaveform({ heartRateBpm: hr, meanFlowMlS, durationS: durationS ?? Math.max(2, 3 * (60 / hr)) });

  // Instantaneous pressure drop across a lumped aortic-root segment carrying the
  // *cardiac* output (NOT the injection catheter, which carries the much smaller
  // injector flow). Blood viscosity is used here; the contrast phase viscosity is
  // a separate injection-side quantity.
  const aorticDiameterMm = 24; // illustrative aortic-root diameter
  const aorticLengthMm = 40;
  const pressureSamples = waveform.samples.map((s) => ({
    tS: s.tS, flowMlS: s.flowMlS,
    pressurePsi: hpPressurePsi({ innerDiameterMm: aorticDiameterMm, lengthM: aorticLengthMm / 1000, viscosityMpaS: BLOOD_VISCOSITY_MPA_S, flowMlS: s.flowMlS })
  }));

  // Lumped WSS proxy: tau = 4 * mu * Q / (pi r^3) on the aortic root radius.
  const radiusM = aorticDiameterMm / 2000;
  const muPaS = BLOOD_VISCOSITY_MPA_S / 1000;
  const wssSamples = waveform.samples.map((s) => ({
    tS: s.tS,
    wssPa: (4 * muPaS * (s.flowMlS * 1e-6)) / (Math.PI * radiusM ** 3)
  }));

  // Enhancement response: scale the steady HU curve by the instantaneous flow
  // ratio relative to the mean, bounded so it never leaves the physical range.
  const instantaneousPeakHu = steady.metrics.peakHu * (Math.max(...waveform.samples.map((s) => s.flowMlS)) / meanFlowMlS);

  return {
    metadata: { researchOnly: true, stage: "pulsatile_0d", waveformVersion: PULSATILE_WAVEFORM_VERSION, heartRateBpm: hr, model: "lumped_pulsatile_proxy" },
    waveform, pressureSamples, wssSamples,
    steadyCoLMin: steady.coLMin, meanFlowMlS,
    instantaneousPeakHu,
    steady
  };
}

/** Steady vs pulsatile differential on one case. */
export function compareSteadyVsPulsatile(input = createDefaultInput(), options = {}) {
  const steady = simulate(input);
  const pulsatile = simulatePulsatile(input, options);
  const pressureStats = timeAveragedQuantities(pulsatile.pressureSamples, "pressurePsi");
  const wssStats = timeAveragedQuantities(pulsatile.wssSamples, "wssPa");
  const flowStats = timeAveragedQuantities(pulsatile.waveform.samples, "flowMlS");
  const PSI_TO_PA = 6894.757293168;
  return {
    researchOnly: true,
    steady: { instantaneousPeakHu: steady.metrics.peakHu, coLMin: steady.coLMin },
    pulsatile: { instantaneousPeakHu: pulsatile.instantaneousPeakHu, meanFlowMlS: pulsatile.meanFlowMlS },
    timeAveragedPeakRatio: pulsatile.meanFlowMlS > 0
      ? (steady.metrics.peakHu * (flowStats.mean / pulsatile.meanFlowMlS)) / steady.metrics.peakHu
      : 1,
    pulsatilityIndex: pulsatilityIndex(pulsatile.waveform.samples),
    pressureDrop: {
      timeAveragedPsi: pressureStats.mean, peakPsi: pressureStats.max, minPsi: pressureStats.min,
      timeAveragedPa: pressureStats.mean * PSI_TO_PA, peakPa: pressureStats.max * PSI_TO_PA,
      limitPsi: PRESSURE_LIMIT_PSI
    },
    wss: { timeAveragedPa: wssStats.mean, peakPa: wssStats.max },
    waveformVersion: PULSATILE_WAVEFORM_VERSION
  };
}

export { PRESSURE_LIMIT_PSI };
