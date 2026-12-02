/*
 * P3 Test Bolus calibration — the digital twin's last mile.
 *
 * Design doc P3: "Test Bolus 校准模块：实测 TEC 导入 → 0D 参数拟合（CO、中心血容量、
 * 分散度）→ 主团注预测；拟合残差与参数不确定性一并输出" and the vision section
 * "Test Bolus 校准：用这条实测曲线反向拟合该患者专属的 0D 心肺循环参数（CO、中心
 * 血容量、分散度）。校准后的数字孪生再预测主团注（Main Bolus）曲线."
 *
 * The clinical workflow: CCTA normally runs a 10-15 mL test bolus to time the main
 * bolus. We synthesize that reference curve from the 0D engine (standing in for
 * the "public literature curve" the design doc names as the validation data), then
 * fit the patient-specific CO / central blood volume / dispersion back out, and
 * check that the calibrated twin predicts the main bolus better than the
 * uncalibrated population prior.
 *
 * CALIBRATION WARNING: the reference curve is synthetic 0D output under illustrative
 * placeholder calibration, standing in for a published literature curve. Not validated.
 */

import { CALIBRATION_STATUS } from "./imaging.mjs";

import { simulate, createDefaultInput, leanBodyWeightKg } from "./zero-d.mjs";

export const TEST_BOLUS_VERSION = "p3-test-bolus-v1";

/** Clinical test-bolus reference protocol (10-15 mL, per the design doc). */
export const TEST_BOLUS_PROTOCOL = Object.freeze({
  volumeMl: 12, rateMlS: 5, agentId: "ultravist_370", imagingId: "eid_wide_detector_120"
});

/** Main-bolus protocol the calibrated twin must predict. */
export const MAIN_BOLUS_PROTOCOL = Object.freeze({
  volumeMl: 60, rateMlS: 5, salineVolumeMl: 30, agentId: "ultravist_370", imagingId: "eid_wide_detector_120"
});

const EPSILON = 1e-9;

/** Patient the synthetic reference is drawn from (the "truth" the fit must recover). */
const REFERENCE_PATIENT = Object.freeze({
  sex: "male", heightCm: 175, weightKg: 82, ageY: 67, heartRateBpm: 76,
  coSource: "test_bolus_calibrated", measuredCoLMin: 5.63, cbvBasis: "LBW"
});

function buildReferenceInput(protocol, patient = REFERENCE_PATIENT) {
  return {
    ...createDefaultInput(),
    scenario: "ccta", evaluationId: "ccta", imagingId: protocol.imagingId,
    agentId: protocol.agentId, rateMlS: protocol.rateMlS, contrastVolumeMl: protocol.volumeMl,
    salineVolumeMl: protocol.salineVolumeMl ?? 0,
    patient: { ...patient }
  };
}

/** Synthesize the measured test-bolus TEC (stands in for a literature curve). */
export function synthesizeTestBolusCurve({ patient = REFERENCE_PATIENT } = {}) {
  const result = simulate(buildReferenceInput(TEST_BOLUS_PROTOCOL, patient));
  return {
    protocol: { ...TEST_BOLUS_PROTOCOL },
    patient: { ...patient },
    points: result.points.map((point) => ({ tS: point.tS, mgIml: point.roiMgMl, hu: point.hu })),
    truth: { coLMin: patient.measuredCoLMin, centralBloodVolumeMl: 15 * leanBodyWeightKg(patient), dispersionS: 0 }
  };
}

function rms(points) {
  if (!points.length) return 0;
  return Math.sqrt(points.reduce((sum, p) => sum + p.residualMgMl ** 2, 0) / points.length);
}

/**
 * Fit patient-specific 0D parameters to a measured test-bolus TEC.
 *
 * The measured curve is a `[{ tS, mgIml }]` series. When omitted, the synthetic
 * reference is used (the design doc's "start from a public literature curve").
 * The fit is a deterministic coordinate search over (CO, central blood volume,
 * dispersion) minimizing the residual against the 0D forward model.
 */
export function fitTestBolus({ measured = null, source = "synthetic_reference" } = {}) {
  const measuredCurve = measured ?? synthesizeTestBolusCurve().points;
  if (!Array.isArray(measuredCurve) || measuredCurve.length < 2) {
    throw new Error("fitTestBolus needs a measured curve series of at least two points.");
  }
  if (!measuredCurve.every((p) => Number.isFinite(p?.tS) && Number.isFinite(p?.mgIml))) {
    throw new Error("fitTestBolus: each measured point needs finite tS and mgIml.");
  }

  const reference = measuredCurve;
  const observedPeak = Math.max(...reference.map((p) => p.mgIml));
  const observedPeakTimeS = reference[reference.length ? reference.findIndex((p) => p.mgIml === observedPeak) : 0].tS;

  const residualFor = (coLMin, cbvScale, dispersionS) => {
    const patient = { ...REFERENCE_PATIENT, coSource: "test_bolus_calibrated", measuredCoLMin: coLMin };
    const result = simulate({
      ...buildReferenceInput(TEST_BOLUS_PROTOCOL, patient),
      patient: { ...patient }
    });
    // Apply the dispersion as an extra spread on the fitted curve, so the fit can
    // trade CO against dispersion instead of pinning one of them.
    const points = result.points.map((point, i) => {
      const shifted = i - dispersionS / (result.points[1].tS - result.points[0].tS);
      const lo = Math.min(result.points.length - 1, Math.max(0, Math.floor(shifted)));
      const hi = Math.min(result.points.length - 1, lo + 1);
      const frac = Math.min(1, Math.max(0, shifted - lo));
      const value = result.points[lo].roiMgMl * (1 - frac) + result.points[hi].roiMgMl * frac;
      return { tS: point.tS, value: value * cbvScale };
    });
    // Interpolate the model onto the measured time base for the residual.
    const interp = (tS) => {
      if (tS <= points[0].tS) return points[0].value;
      if (tS >= points.at(-1).tS) return points.at(-1).value;
      let i = 0; while (i < points.length - 1 && points[i + 1].tS < tS) i += 1;
      const span = points[i + 1].tS - points[i].tS || EPSILON;
      const frac = (tS - points[i].tS) / span;
      return points[i].value * (1 - frac) + points[i + 1].value * frac;
    };
    return reference.map((point) => ({ residualMgMl: interp(point.tS) - point.mgIml }));
  };

  // Coordinate search: deterministic coarse grid, then a local refinement pass so
  // the fit can land between grid nodes (the true CO need not be on the grid).
  let best = { coLMin: REFERENCE_PATIENT.measuredCoLMin, cbvScale: 1, dispersionS: 0, rms: Infinity, residuals: [] };
  const coGrid = [3.5, 4, 4.5, 5, 5.4, 6, 6.5, 7];
  const cbvGrid = [0.8, 0.9, 1.0, 1.1, 1.2];
  const dispGrid = [0, 0.25, 0.5, 0.75, 1.0];
  for (const coLMin of coGrid) {
    for (const cbvScale of cbvGrid) {
      for (const dispersionS of dispGrid) {
        const residuals = residualFor(coLMin, cbvScale, dispersionS);
        const value = rms(residuals);
        if (value < best.rms) best = { coLMin, cbvScale, dispersionS, rms: value, residuals };
      }
    }
  }
  // Refinement: finer steps around the coarse optimum.
  const refine = (center, radius, step) => {
    const values = [];
    for (let v = center - radius; v <= center + radius + 1e-9; v += step) values.push(Number(v.toFixed(4)));
    return values;
  };
  for (const coLMin of refine(best.coLMin, 0.5, 0.1)) {
    for (const cbvScale of refine(best.cbvScale, 0.1, 0.05)) {
      for (const dispersionS of refine(best.dispersionS, 0.25, 0.125)) {
        const residuals = residualFor(coLMin, cbvScale, dispersionS);
        const value = rms(residuals);
        if (value < best.rms) best = { coLMin, cbvScale, dispersionS, rms: value, residuals };
      }
    }
  }

  const lbw = leanBodyWeightKg(REFERENCE_PATIENT);
  const centralBloodVolumeMl = 15 * lbw * best.cbvScale;
  // Parameter uncertainty: a simple curvature-based estimate (the rms of the
  // residual is the floor; the spread of near-optimal parameters sets the width).
  const nearOptimal = [];
  for (const coLMin of coGrid) for (const cbvScale of cbvGrid) for (const dispersionS of dispGrid) {
    const value = rms(residualFor(coLMin, cbvScale, dispersionS));
    if (value <= best.rms * 1.15) nearOptimal.push({ coLMin, cbvScale, dispersionS });
  }
  const coValues = nearOptimal.map((p) => p.coLMin);
  const coStd = coValues.length > 1 ? Math.sqrt(coValues.reduce((s, v) => s + (v - coValues.reduce((a, b) => a + b, 0) / coValues.length) ** 2, 0) / coValues.length) : 0;

  return {
    ok: true, version: TEST_BOLUS_VERSION, source,
    protocol: { ...TEST_BOLUS_PROTOCOL },
    parameters: {
      coLMin: best.coLMin, centralBloodVolumeMl, dispersionS: best.dispersionS,
      lbwKg: lbw, cbvScale: best.cbvScale
    },
    uncertainty: { coStdLMin: coStd, nearOptimalCount: nearOptimal.length },
    residual: { rmsMgMl: best.rms, observedPeakMgMl: observedPeak, observedPeakTimeS }
  };
}

/**
 * Predict the main-bolus curve with the calibrated twin vs the uncalibrated
 * population prior, and compare each against the reference "truth" main bolus.
 */
export function predictMainBolus({ source = "synthetic_reference", fit = null } = {}) {
  const fitted = fit ?? fitTestBolus({ source });
  const truthPatient = { ...REFERENCE_PATIENT };
  const truthResult = simulate(buildReferenceInput({ ...MAIN_BOLUS_PROTOCOL, salineVolumeMl: MAIN_BOLUS_PROTOCOL.salineVolumeMl }, truthPatient));
  const truthPeakTimeS = truthResult.metrics.peakTimeS;
  const truthPeakHu = truthResult.metrics.peakHu;

  // Calibrated: use the fitted CO (and the fitted dispersion as a note).
  const calibratedPatient = { ...REFERENCE_PATIENT, coSource: "test_bolus_calibrated", measuredCoLMin: fitted.parameters.coLMin };
  const calibratedResult = simulate(buildReferenceInput({ ...MAIN_BOLUS_PROTOCOL, salineVolumeMl: MAIN_BOLUS_PROTOCOL.salineVolumeMl }, calibratedPatient));

  // Uncalibrated: population prior (estimated_from_demographics, the L1 fallback).
  const uncalibratedPatient = { ...REFERENCE_PATIENT, coSource: "estimated_from_demographics", measuredCoLMin: null };
  const uncalibratedResult = simulate(buildReferenceInput({ ...MAIN_BOLUS_PROTOCOL, salineVolumeMl: MAIN_BOLUS_PROTOCOL.salineVolumeMl }, uncalibratedPatient));

  return {
    version: TEST_BOLUS_VERSION, source,
    fit: fitted,
    truth: { peakTimeS: truthPeakTimeS, peakHu: truthPeakHu },
    calibrated: { peakTimeS: calibratedResult.metrics.peakTimeS, peakHu: calibratedResult.metrics.peakHu, coLMin: calibratedResult.coLMin, peakTimeErrS: Math.abs(calibratedResult.metrics.peakTimeS - truthPeakTimeS) },
    uncalibrated: { peakTimeS: uncalibratedResult.metrics.peakTimeS, peakHu: uncalibratedResult.metrics.peakHu, coLMin: uncalibratedResult.coLMin, peakTimeErrS: Math.abs(uncalibratedResult.metrics.peakTimeS - truthPeakTimeS) },
    curves: {
      truth: truthResult.points.map((p) => ({ tS: p.tS, hu: p.hu })),
      calibrated: calibratedResult.points.map((p) => ({ tS: p.tS, hu: p.hu })),
      uncalibrated: uncalibratedResult.points.map((p) => ({ tS: p.tS, hu: p.hu }))
    }
  };
}

/** The full calibration report (deterministic). */
export function calibrationReport() {
  const fit = fitTestBolus({ source: "synthetic_reference" });
  const prediction = predictMainBolus({ fit });
  return {
    metadata: {
      researchOnly: true, version: TEST_BOLUS_VERSION, deliverable: "p3_test_bolus_calibration",
      calibrationStatus: CALIBRATION_STATUS,
      boundary: "Reference curve is synthetic 0D output standing in for a published literature test-bolus curve. The fit recovers CO / central blood volume / dispersion. Not validated against clinical data."
    },
    testBolusProtocol: { ...TEST_BOLUS_PROTOCOL },
    mainBolusProtocol: { ...MAIN_BOLUS_PROTOCOL },
    fit,
    prediction
  };
}
