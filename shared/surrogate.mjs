/*
 * P3 online surrogate — the millisecond-level fast model.
 *
 * Design doc P3: "代理模型：以算例库（P1 起留存）训练 FNO/GNN 代理；严格留出集
 * 评估；推理服务与 0D 共用输入契约" and the two-state table entry "在线代理模型
 * · 毫秒级（<100 ms）· CFD 蒸馏近似 · P3".
 *
 * Route decision (operator-set, this phase): the *0D* fast surrogate is a
 * lightweight, INTERPRETABLE regression — NOT a field-to-field operator learner.
 * The design gate is TEC peak error <= 10% at < 100 ms, and that gate does not
 * need an operator learner. This module fits a closed-form Bayesian (ridge)
 * posterior over a physics-informed basis:
 *   - the raw interpretable protocol/patient features (pinned by the tests),
 *   - expanded into derived hemodynamic quantities (iodine load, central blood
 *     volume, injection duration, cardiac output) produced by the same default
 *     patient contract as the forward engine, whose logs are the natural
 *     scale for a peak-concentration model (peak ~ mass / volume),
 *   - then a cubic polynomial in that log space, which captures the strong
 *     saturation of the peak in contrast volume and its steep fall with height.
 *
 * The feature contract carries the default patient basis implicitly. Training
 * targets are always produced by `simulate(inputFromFeatures(...))`, so a
 * default-basis or L1-CO update retrains the deterministic surrogate against
 * the current authoritative 0D engine rather than retaining stale formulas.
 * The posterior gives both a point prediction and a predictive sigma (the CI),
 * and the whole thing plugs straight into the inverse-optimizer's inner search.
 *
 * The 3D FIELD surrogate (FNO + residual U-Net) is a SEPARATE module
 * (field-surrogate.mjs); it is only needed when the surrogate must emit a 3D
 * field on the fixed ideal-geometry families.
 *
 * Applicability-domain discipline (design doc): a query outside the training
 * feature range is flagged low-confidence (`inDomain: false`) and never silently
 * extrapolated.
 *
 * CALIBRATION WARNING: the 0D targets use the versioned registry, which is
 * partially sourced and partially illustrative. No record is locally validated.
 */

import { CALIBRATION_STATUS } from "./imaging.mjs";

import { simulate, createDefaultInput, estimateTransportPoolVolumeMl, estimateCoLMin } from "./zero-d.mjs";

export const SURROGATE_VERSION = "p3-surrogate-v1";
export const SURROGATE_ROUTE = "regression";

/** Acceptance gate from the design doc P3 panel (rolling gate). */
export const SURROGATE_GATE = Object.freeze({
  maxPeakRelErr: 0.10,   // TEC peak error <= 10%
  maxInferenceMs: 100,   // single-shot inference < 100 ms
  target: "TEC peak"
});

/** Interpretable raw feature space. Order is fixed and pinned by the tests. */
export const SURROGATE_FEATURE_NAMES = Object.freeze([
  "rateMlS", "contrastVolumeMl", "salineVolumeMl", "weightKg", "heightCm", "ageY", "heartRateBpm", "scenarioCcta"
]);

/** Training / applicability domain. Queries outside these ranges are low-confidence. */
export const SURROGATE_FEATURE_RANGES = Object.freeze({
  rateMlS: { min: 2, max: 7 },
  contrastVolumeMl: { min: 20, max: 90 },
  salineVolumeMl: { min: 0, max: 60 },
  weightKg: { min: 45, max: 140 },
  heightCm: { min: 145, max: 205 },
  ageY: { min: 18, max: 90 },
  heartRateBpm: { min: 45, max: 120 },
  scenarioCcta: { min: 0, max: 1 }
});

const EPSILON = 1e-9;
const IODINE_FRACTION = 0.37; // Ultravist 370 mgI/mL -> gI per mL

/** Map a 0D input (or a bare protocol/patient pair) to the raw feature vector. */
export function featuresFromInput(input = createDefaultInput()) {
  const p = { ...createDefaultInput(), ...input, patient: { ...createDefaultInput().patient, ...(input.patient ?? {}) } };
  return [
    p.rateMlS,
    p.contrastVolumeMl,
    p.salineVolumeMl,
    p.patient.weightKg,
    p.patient.heightCm,
    p.patient.ageY,
    p.patient.heartRateBpm,
    (p.scenario ?? p.evaluationId) === "ctpa" ? 0 : 1
  ];
}

/** Rebuild a runnable 0D input from a raw feature vector (so the surrogate shares the 0D contract). */
export function inputFromFeatures(features) {
  const [rateMlS, contrastVolumeMl, salineVolumeMl, weightKg, heightCm, ageY, heartRateBpm, scenarioCcta] = features;
  return {
    ...createDefaultInput(),
    rateMlS, contrastVolumeMl, salineVolumeMl,
    scenario: scenarioCcta >= 0.5 ? "ccta" : "ctpa",
    evaluationId: scenarioCcta >= 0.5 ? "ccta" : "ctpa",
    patient: { ...createDefaultInput().patient, weightKg, heightCm, ageY, heartRateBpm }
  };
}

/**
 * Derived hemodynamic quantities. These are the interpretable physical drivers
 * of the peak: iodine load, central blood volume, injection duration, cardiac
 * output, plus the scenario indicator. `log(peak)` is naturally a smooth
 * function of their logs (peak ~ mass/volume), which is why the basis is built
 * here rather than on the raw axes.
 */
export function derivedFeatures(features) {
  const [rateMlS, contrastVolumeMl, , weightKg, heightCm, ageY, heartRateBpm, scenarioCcta] = features;
  const patient = { ...createDefaultInput().patient, sex: "male", heightCm, weightKg, ageY, heartRateBpm, coSource: "estimated_from_demographics", measuredCoLMin: null };
  // The peak is driven by the serial transport capacity the 0D engine actually
  // integrates, not by the reported whole-blood basis. Deriving it from the same
  // function keeps the surrogate's log coordinate aligned with the forward model
  // when the transport pool is reparameterized.
  const centralBloodVolumeMl = estimateTransportPoolVolumeMl(patient);
  const iodineG = contrastVolumeMl * IODINE_FRACTION;
  const durationS = contrastVolumeMl / Math.max(rateMlS, 0.1);
  const coLMin = estimateCoLMin(patient);
  return { iodineG, centralBloodVolumeMl, durationS, coLMin, scenarioCcta };
}

/** Log-scale design coordinates: [log iodine, log cbv, log duration, log CO, scenario]. */
function logCoordinates(features) {
  const d = derivedFeatures(features);
  return [Math.log(Math.max(d.iodineG, EPSILON)), Math.log(Math.max(d.centralBloodVolumeMl, EPSILON)),
    Math.log(Math.max(d.durationS, EPSILON)), Math.log(Math.max(d.coLMin, EPSILON)), d.scenarioCcta];
}

/**
 * Cubic polynomial basis over the 5 log coordinates:
 *   [1, x_i, x_i^2, x_i^3, x_i^2 x_j, x_i x_j^2, x_i x_j x_k].
 * Every term is interpretable (a main effect, a curvature, or a named
 * interaction), and the cubic captures the peak's saturation in iodine load.
 */
function expandBasis(x) {
  const d = x.length;
  const terms = [1, ...x];
  for (let i = 0; i < d; i += 1) terms.push(x[i] * x[i]);
  for (let i = 0; i < d; i += 1) terms.push(x[i] ** 3);
  for (let i = 0; i < d; i += 1) for (let j = i + 1; j < d; j += 1) { terms.push(x[i] * x[i] * x[j]); terms.push(x[i] * x[j] * x[j]); }
  for (let i = 0; i < d; i += 1) for (let j = i + 1; j < d; j += 1) for (let k = j + 1; k < d; k += 1) terms.push(x[i] * x[j] * x[k]);
  return terms;
}
function basisDimension(d) { return 1 + 3 * d + d * (d - 1) + (d * (d - 1) * (d - 2)) / 6; }

function designRow(features) { return expandBasis(logCoordinates(features)); }

/**
 * Deterministic training-set generator. Sweeps the protocol/patient space so the
 * library covers the input domain; the same call always yields the same set.
 * `offset` shifts the sweep so a held-out set can be drawn without overlap.
 */
export function buildTrainingSet({ count = 400, offset = 0 } = {}) {
  const ranges = SURROGATE_FEATURE_RANGES;
  const features = [];
  const curves = [];
  const times = [];
  const peaks = [];
  // A low-discrepancy (irrational-rotation) sweep over the 7 continuous axes:
  // deterministic, well-spread, and cheap to extend to any count.
  const alphas = [0.6180339887, 0.4142135624, 0.7320508076, 0.2360679775, 0.6457513111, 0.3166247904, 0.6055512755];
  for (let i = 0; i < count; i += 1) {
    const index = i + offset;
    const draw = (axis) => {
      const frac = (index * alphas[axis] + 0.137 * axis) % 1;
      const { min, max } = ranges[SURROGATE_FEATURE_NAMES[axis]];
      return min + frac * (max - min);
    };
    const feature = [
      draw(0), Math.round(draw(1)), draw(2), draw(3), draw(4), draw(5), draw(6),
      index % 2 === 0 ? 1 : 0
    ];
    const result = simulate(inputFromFeatures(feature));
    features.push(feature);
    curves.push(result.points.map((point) => point.roiMgMl));
    times.push(result.points.map((point) => point.tS));
    peaks.push(result.metrics.peakRoiMgMl);
  }
  return { features, curves, times, peaks };
}

function mean(values) { return values.reduce((a, b) => a + b, 0) / Math.max(1, values.length); }

/** Solve a small dense linear system (Gaussian elimination with partial pivoting). */
function solveLinearSystem(matrix, rhs) {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const diag = a[col][col];
    if (Math.abs(diag) < EPSILON) continue;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col] / diag;
      for (let k = col; k <= n; k += 1) a[row][k] -= factor * a[col][k];
    }
  }
  return a.map((row, i) => (Math.abs(row[i]) < EPSILON ? 0 : row[n] / row[i]));
}

function invertMatrix(matrix) {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const diag = a[col][col] || EPSILON;
    for (let k = 0; k < 2 * n; k += 1) a[col][k] /= diag;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let k = 0; k < 2 * n; k += 1) a[row][k] -= factor * a[col][k];
    }
  }
  return a.map((row) => row.slice(n));
}

/**
 * Train the interpretable cubic-log surrogate with a Bayesian (ridge) posterior.
 * The posterior gives both point predictions and a predictive sigma for the CI.
 * This is a closed-form fit: deterministic, fast, and interpretable. The target
 * is log(peak), so the residual sigma is multiplicative in linear space.
 */
export function trainSurrogate({ trainingSet, ridgeLambda = 5e-5, noiseVariance = null } = {}) {
  // The basis has 46 terms. Doubling the deterministic coverage after a physics
  // contract change keeps the held-out error below the published 10% gate while
  // preserving a closed-form, millisecond inference path.
  const set = trainingSet ?? buildTrainingSet({ count: 800 });
  const design = set.features.map(designRow);
  const targets = set.peaks.map((p) => Math.log(Math.max(p, EPSILON)));
  const p = design[0].length;
  // Posterior precision: A = X^T X + lambda I ; b = X^T y
  const precision = Array.from({ length: p }, () => Array(p).fill(0));
  const rhs = Array(p).fill(0);
  for (let i = 0; i < design.length; i += 1) {
    const row = design[i];
    for (let a = 0; a < p; a += 1) {
      for (let b = 0; b < p; b += 1) precision[a][b] += row[a] * row[b];
      rhs[a] += row[a] * targets[i];
    }
  }
  for (let d = 1; d < p; d += 1) precision[d][d] += ridgeLambda;
  const covariance = invertMatrix(precision);
  const beta = solveLinearSystem(precision, rhs);
  // Residual-based noise variance (for the predictive interval), in log space.
  let sse = 0;
  for (let i = 0; i < design.length; i += 1) {
    let pred = 0; for (let a = 0; a < p; a += 1) pred += design[i][a] * beta[a];
    sse += (targets[i] - pred) ** 2;
  }
  const sigma2 = noiseVariance ?? Math.max(sse / Math.max(1, design.length - p), 1e-8);
  return {
    version: SURROGATE_VERSION, route: SURROGATE_ROUTE, p,
    featureNames: [...SURROGATE_FEATURE_NAMES], beta, covariance, sigma2,
    trainingCount: set.features.length
  };
}

function inDomain(features) {
  return features.every((value, d) => {
    const range = SURROGATE_FEATURE_RANGES[SURROGATE_FEATURE_NAMES[d]];
    return value >= range.min - 1e-6 && value <= range.max + 1e-6;
  });
}

/**
 * Single-shot surrogate prediction: point estimate + confidence interval.
 * `authoritative: false` is explicit — the 0D forward model remains the source
 * of truth; the surrogate is a fast inner-search approximation.
 */
export function surrogatePredict(model, features) {
  const x = designRow(features);
  let meanLog = 0;
  for (let a = 0; a < model.p; a += 1) meanLog += x[a] * model.beta[a];
  // Predictive variance in log space = sigma2 * (1 + x^T Cov x)
  let quad = 0;
  for (let a = 0; a < model.p; a += 1) {
    let row = 0; for (let b = 0; b < model.p; b += 1) row += model.covariance[a][b] * x[b];
    quad += x[a] * row;
  }
  const variance = model.sigma2 * (1 + quad);
  const stdLog = Math.sqrt(Math.max(variance, 0));
  const peakMgMl = Math.exp(meanLog);
  const z = 1.96; // 95% interval
  return {
    version: SURROGATE_VERSION, peakMgMl,
    ci: {
      lowMgMl: Math.exp(meanLog - z * stdLog), highMgMl: Math.exp(meanLog + z * stdLog),
      // Reported sigma is on the linear scale, at the peak.
      stdMgMl: peakMgMl * stdLog
    },
    inDomain: inDomain(features),
    authoritative: false
  };
}

/** Held-out evaluation against the gate. */
export function evaluateSurrogate(model, heldOutSet) {
  const set = heldOutSet ?? buildTrainingSet({ count: 60, offset: 9000 });
  let maxPeakRelErr = 0;
  let sumRelErr = 0;
  const errors = [];
  for (let i = 0; i < set.features.length; i += 1) {
    const truth = set.peaks[i];
    const prediction = surrogatePredict(model, set.features[i]);
    const relErr = truth > 0 ? Math.abs(prediction.peakMgMl - truth) / truth : 0;
    errors.push(relErr);
    sumRelErr += relErr;
    if (relErr > maxPeakRelErr) maxPeakRelErr = relErr;
  }
  return {
    count: set.features.length,
    maxPeakRelErr, meanPeakRelErr: sumRelErr / Math.max(1, set.features.length),
    withinGate: maxPeakRelErr <= SURROGATE_GATE.maxPeakRelErr,
    gate: { ...SURROGATE_GATE }
  };
}

/** A platform-neutral high-resolution clock (Node `process.hrtime` or browser `performance`). */
function nowMs() {
  if (typeof process !== "undefined" && process.hrtime?.bigint) return Number(process.hrtime.bigint()) / 1e6;
  if (typeof performance !== "undefined" && performance.now) return performance.now();
  return Date.now();
}

/** Measure single-shot inference latency in milliseconds (median of `repeats`). */
export function measureInferenceMs(model, features, repeats = 100) {
  const samples = [];
  for (let i = 0; i < repeats; i += 1) {
    const start = nowMs();
    surrogatePredict(model, features);
    const end = nowMs();
    samples.push(end - start);
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

let cachedModel = null;
let cachedReport = null;

/**
 * The default trained surrogate, with its gate report. Trained once and cached,
 * so the inverse optimizer and the web panel share one model.
 */
export function getDefaultSurrogate() {
  if (!cachedModel) {
    cachedModel = trainSurrogate({ trainingSet: buildTrainingSet({ count: 800 }) });
    const heldOut = evaluateSurrogate(cachedModel);
    const features = featuresFromInput(createDefaultInput());
    cachedReport = {
      version: SURROGATE_VERSION, route: SURROGATE_ROUTE,
      calibrationStatus: CALIBRATION_STATUS,
      featureNames: [...SURROGATE_FEATURE_NAMES],
      trainingCount: cachedModel.trainingCount,
      heldOut: { maxPeakRelErr: heldOut.maxPeakRelErr, meanPeakRelErr: heldOut.meanPeakRelErr, withinGate: heldOut.withinGate },
      gate: { ...SURROGATE_GATE },
      inferenceMs: measureInferenceMs(cachedModel, features, 200),
      domain: Object.fromEntries(SURROGATE_FEATURE_NAMES.map((name) => [name, { ...SURROGATE_FEATURE_RANGES[name] }])),
      boundary: "Fast 0D regression surrogate (CFD-distilled approximation). It is not the 3D CFD solve; that remains the second compute layer, not run here. Out-of-domain queries return low confidence."
    };
  }
  return { ...cachedModel, report: cachedReport };
}

export { createDefaultInput, simulate };
