import test from "node:test";
import assert from "node:assert/strict";
import {
  BAE_TBW_CENTRAL_POOL_ML_PER_KG, BAE_TBW_WHOLE_BLOOD_ML_PER_KG,
  CATHETERS, CONTRAST_AGENTS, CONTRAST_VOLUME_MAX_ML, CONTRAST_VOLUME_MIN_ML,
  CONTRAST_VOLUME_STEP_ML, PRESSURE_LIMIT_PSI, PROTOCOL_EVALUATION_DURATION_S,
  PROTOCOL_RATE_GRID_ML_S, TRANSPORT_POOL_ML_PER_KG_LBW, createDefaultInput,
  contrastProperties, clampFlowToPressure, estimateCentralBloodVolumeMl,
  estimateCoLMin, estimateTransportPoolVolumeMl, hydraulicPressure,
  interpolateTemperature, optimizeProtocol, simulate
} from "../shared/zero-d.mjs";
import {
  CALIBRATION_RECORDS, CALIBRATION_STATUS_PLACEHOLDER, getCalibrationForCondition
} from "../shared/calibration-registry.mjs";
import {
  EVALUATION_CONDITIONS, IMAGING_CONDITIONS, concentrationToHu,
  patientAttenuationFactor
} from "../shared/imaging.mjs";
import { conditionDefinitions } from "../shared/spectrum.mjs";
import { LIVER_DUAL_INPUT_PARAMETERS } from "../shared/liver-dual-input.mjs";
import { assessInjectionSafety } from "../shared/injection-safety.mjs";
import { solveInverse, verifyWithForward } from "../shared/inverse-optimize.mjs";

const EPS = 1e-8;
const RUNNABLE_AGENTS = Object.keys(CONTRAST_AGENTS).filter((id) => {
  try { contrastProperties(id, 20); contrastProperties(id, 37); return true; } catch { return false; }
});
const SCENARIOS = ["ccta", "ctpa", "head_neck_cta", "abdominal_liver_cta"];
const IMAGING_IDS = conditionDefinitions().map((condition) => condition.id);

function deepFreeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
function stable(value) { return JSON.stringify(value); }

// This is intentionally a cartesian contract test, not a small spot check:
// patient × agent × temperature × catheter × rate × imaging × scenario.
test("invariants: authoritative 0D is deterministic, finite, and mass-bounded across the full practical input grid", () => {
  const base = createDefaultInput();
  const patients = [
    { sex: "female", heightCm: 160, weightKg: 55, ageY: 35, heartRateBpm: 60 },
    { sex: "male", heightCm: 175, weightKg: 70, ageY: 60, heartRateBpm: 70 },
    { sex: "male", heightCm: 190, weightKg: 110, ageY: 80, heartRateBpm: 90 }
  ];
  let cases = 0;
  for (const patient of patients) for (const agentId of RUNNABLE_AGENTS) for (const temperatureC of [20, 28.5, 37]) {
    for (const catheter of Object.values(CATHETERS)) for (const rateMlS of [3, 6]) {
      for (const imagingId of IMAGING_IDS) for (const scenario of SCENARIOS) {
        const input = deepFreeze({ ...base, agentId, temperatureC, catheter: { ...catheter }, rateMlS, imagingId, scenario, evaluationId: scenario, patient: { ...base.patient, ...patient } });
        const a = simulate(input); const b = simulate(input);
        assert.equal(stable(a), stable(b), `${agentId}/${temperatureC}/${catheter.gauge}/${imagingId}/${scenario} must be deterministic`);
        const injectedMg = a.metrics.totalIodineG * 1000;
        for (const point of a.points) {
          const totalMass = point.rightHeartMassMg + point.pulmonaryMassMg + point.leftHeartMassMg + point.aorticRootMassMg;
          assert.ok(Number.isFinite(totalMass) && totalMass >= -EPS && totalMass <= injectedMg + EPS);
          assert.ok(point.roiMgMl >= -EPS && point.hu >= -EPS);
        }
        assert.ok(a.metrics.contrastPressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5);
        assert.ok(a.metrics.salinePressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5);
        cases += 1;
      }
    }
  }
  assert.ok(cases >= 3 * RUNNABLE_AGENTS.length * 3 * 4 * 2 * IMAGING_IDS.length * 4);
});

test("invariants: CBV bases and Bae/Guyton L1 CO are explicit, monotone, and preserve measurement precedence", () => {
  assert.equal(BAE_TBW_WHOLE_BLOOD_ML_PER_KG, 125);
  assert.equal(BAE_TBW_CENTRAL_POOL_ML_PER_KG, 125);
  assert.equal(TRANSPORT_POOL_ML_PER_KG_LBW, 15);
  const reference = { sex: "male", heightCm: 175, weightKg: 70, ageY: 60, heartRateBpm: 70, coSource: "estimated_from_demographics" };
  assert.equal(estimateCentralBloodVolumeMl({ ...reference, cbvBasis: "TBW" }), 8750);
  assert.ok(Math.abs(estimateTransportPoolVolumeMl({ ...reference, cbvBasis: "TBW" }) - 847.8) < 1e-6);
  assert.ok(Math.abs(estimateCentralBloodVolumeMl({ ...reference, cbvBasis: "LBW" }) - 847.8) < 1e-6);
  assert.ok(Math.abs(estimateTransportPoolVolumeMl({ ...reference, cbvBasis: "LBW" }) - 847.8) < 1e-6);
  const heavyTbwPool = estimateTransportPoolVolumeMl({ ...reference, cbvBasis: "TBW", weightKg: 110 });
  assert.ok(Math.abs(heavyTbwPool - 1056.4041) < 1e-3, `110 kg TBW pool must saturate near LBW capacity, got ${heavyTbwPool}`);
  assert.equal(heavyTbwPool, estimateTransportPoolVolumeMl({ ...reference, cbvBasis: "LBW", weightKg: 110 }));
  assert.ok(Math.abs(estimateCentralBloodVolumeMl({ ...reference, cbvBasis: "BSA" }) - 1199.0302794805104) < 1e-6);
  assert.ok(Math.abs(estimateTransportPoolVolumeMl({ ...reference, cbvBasis: "BSA" }) - 1199.0302794805104) < 1e-6);
  assert.ok(Math.abs(estimateCoLMin(reference) - 5.060801867621353) < 1e-9);
  assert.equal(estimateCoLMin({ ...reference, coSource: "measured", measuredCoLMin: 4.2 }), 4.2);
  assert.equal(estimateCoLMin({ ...reference, coSource: "test_bolus_calibrated", measuredCoLMin: 5.7 }), 5.7);
  for (const basis of ["TBW", "LBW", "BSA"]) {
    let previous = -Infinity;
    for (let weightKg = 40; weightKg <= 150; weightKg += 0.5) {
      const value = estimateCentralBloodVolumeMl({ ...reference, cbvBasis: basis, weightKg });
      assert.ok(value > previous, `${basis} must increase at ${weightKg} kg`);
      previous = value;
    }
  }
  assert.throws(() => estimateCentralBloodVolumeMl({ ...reference, cbvBasis: "invalid" }), /TBW, LBW, or BSA/);
});

test("invariants: pressure is monotone and hard-clamped for both phases across catheter, viscosity, and request grids", () => {
  for (const fluidKind of ["contrast", "saline"]) for (const catheter of Object.values(CATHETERS)) {
    for (const viscosityMpaS of fluidKind === "saline" ? [0.7] : [4.7, 10, 25.4]) {
      let lastPressure = -Infinity; let lastEffective = -Infinity;
      for (let requestedFlowMlS = 0; requestedFlowMlS <= 15; requestedFlowMlS += 0.25) {
        const common = { requestedFlowMlS, viscosityMpaS, densityKgM3: fluidKind === "saline" ? 1000 : 1100, fluidKind, catheter, extension: createDefaultInput().extension };
        const raw = hydraulicPressure({ ...common, flowMlS: requestedFlowMlS });
        const limited = clampFlowToPressure(common);
        assert.ok(raw.totalPsi + EPS >= lastPressure, `${fluidKind}/${catheter.gauge}: pressure fell at ${requestedFlowMlS}`);
        assert.ok(limited.effectiveFlowMlS + EPS >= lastEffective, `${fluidKind}/${catheter.gauge}: effective flow fell at ${requestedFlowMlS}`);
        assert.ok(limited.effectiveFlowMlS <= requestedFlowMlS + EPS);
        assert.ok(limited.pressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5);
        lastPressure = raw.totalPsi; lastEffective = limited.effectiveFlowMlS;
      }
    }
  }
});

test("invariants: temperature interpolation is endpoint-exact, linear, and refuses extrapolation or unsourced cells", () => {
  for (const id of Object.keys(CONTRAST_AGENTS)) {
    const agent = CONTRAST_AGENTS[id];
    const runnable = RUNNABLE_AGENTS.includes(id);
    if (!runnable) {
      assert.throws(() => contrastProperties(id, 20), /not verified/);
      continue;
    }
    const mid = contrastProperties(id, 28.5);
    assert.equal(contrastProperties(id, 20).viscosityMpaS, agent.viscosityMpaS[20]);
    assert.equal(contrastProperties(id, 37).densityKgM3, agent.densityGml[37] * 1000);
    assert.ok(Math.abs(mid.viscosityMpaS - (agent.viscosityMpaS[20] + agent.viscosityMpaS[37]) / 2) < EPS);
    for (const bad of [19.99, 37.01, -1, 100, NaN, Infinity]) assert.throws(() => interpolateTemperature(agent.viscosityMpaS, bad), /finite|within/);
  }
});

test("invariants: HU is concentration-monotone, attenuation is bounded, and every calibration remains traceable", () => {
  assert.equal(CALIBRATION_RECORDS.length, IMAGING_IDS.length);
  for (const id of IMAGING_IDS) {
    const imaging = IMAGING_CONDITIONS[id];
    const calibration = getCalibrationForCondition(id);
    assert.equal(imaging.calibrationId, calibration.calibrationId);
    assert.equal(imaging.validated, false);
    assert.ok(imaging.huPerMgIMl > 0 && imaging.noisePenalty > 0);
    assert.equal(concentrationToHu(0, imaging), 0);
    assert.ok(concentrationToHu(2, imaging) > concentrationToHu(1, imaging));
    if (calibration.status === CALIBRATION_STATUS_PLACEHOLDER) assert.equal(calibration.uncertaintyHuPerMgIMl, null);
  }
  for (const detectorType of ["eid", "pcct"]) {
    let previous = Infinity;
    for (let weightKg = 40; weightKg <= 250; weightKg += 1) {
      const value = patientAttenuationFactor({ weightKg, detectorType });
      assert.ok(value >= 0.65 && value <= 1 && value <= previous + EPS);
      previous = value;
    }
  }
});

test("invariants: advisory safety reads solved physics and cannot mutate it", () => {
  const input = deepFreeze({ ...createDefaultInput(), catheter: { ...CATHETERS["22G"] }, rateMlS: 6, contrastVolumeMl: 90, temperatureC: 20 });
  const result = simulate(input);
  const before = stable({ catheter: input.catheter, pressure: result.metrics.contrastPressure });
  const safety = assessInjectionSafety({ catheter: input.catheter, plannedRateMlS: input.rateMlS, effectiveRateMlS: result.metrics.effectiveContrastRateMlS, contrastVolumeMl: input.contrastVolumeMl, viscosityMpaS: result.phasePlan[0].viscosityMpaS, densityKgM3: result.phasePlan[0].densityKgM3, pressure: result.metrics.contrastPressure });
  assert.equal(stable({ catheter: input.catheter, pressure: result.metrics.contrastPressure }), before);
  assert.equal(safety.safetyClass, "advisory"); assert.equal(safety.advisory, true); assert.equal(safety.isDiagnosis, false);
  assert.equal(safety.totalPressurePsi, result.metrics.contrastPressure.totalPsi);
  assert.equal(safety.effectiveRateMlS, result.metrics.effectiveContrastRateMlS);
  assert.equal(Object.isFrozen(safety), true); assert.equal(Object.isFrozen(safety.flags), true);
});

test("invariants: liver dual-input weights sum to one and combine pointwise", () => {
  const p = LIVER_DUAL_INPUT_PARAMETERS;
  assert.ok(Math.abs(p.arterialWeight + p.portalWeight - 1) < EPS);
  const result = simulate({ ...createDefaultInput(), scenario: "abdominal_liver_cta", evaluationId: "abdominal_liver_cta" });
  for (const point of result.points) {
    assert.ok(Math.abs(point.roiMgMl - (p.arterialWeight * point.arterialRoiMgMl + p.portalWeight * point.portalRoiMgMl)) < 1e-10);
  }
});

test("invariants: optimize and inverse share explicit grids, imaging, scenario band, duration, and non-mutating inputs", () => {
  const base = createDefaultInput();
  for (const scenario of ["ccta", "ctpa", "head_neck_cta", "abdominal_liver_cta"]) for (const imagingId of ["pcct_cdte_70", "eid_wide_detector_120", "eid_wide_detector_80", "pcct_deep_silicon_70"]) {
    const input = deepFreeze({ ...base, scenario, evaluationId: scenario, imagingId, patient: { ...base.patient, weightKg: 70 } });
    const proposal = optimizeProtocol(input, { targetHu: EVALUATION_CONDITIONS[scenario].targetHu, minimumPlatformS: 4 });
    const inverse = solveInverse({ scenario, patient: input.patient, imagingId });
    assert.ok(PROTOCOL_RATE_GRID_ML_S.includes(proposal.result.input.rateMlS));
    assert.ok(PROTOCOL_RATE_GRID_ML_S.includes(inverse.protocol?.rateMlS ?? inverse.nearestFeasible.protocol.rateMlS));
    assert.equal(proposal.result.input.durationS, PROTOCOL_EVALUATION_DURATION_S);
    assert.equal(inverse.imagingId, imagingId);
    assert.equal(inverse.constraints.huMin, EVALUATION_CONDITIONS[scenario].minHu ?? EVALUATION_CONDITIONS[scenario].targetHu - 25);
    assert.equal(inverse.constraints.huMax, EVALUATION_CONDITIONS[scenario].maxHu ?? EVALUATION_CONDITIONS[scenario].targetHu + 25);
    // The surrogate is presently trained for CCTA/CTPA only; head-neck/liver
    // remain explicit forward-model scope extensions rather than false green
    // inverse claims. Where it does report feasible, forward recheck must hold.
    if (inverse.feasible) {
      assert.ok(inverse.prediction.peakHu >= inverse.constraints.huMin && inverse.prediction.peakHu <= inverse.constraints.huMax);
    }
    assert.equal(inverse.feasible, proposal.feasible, `${scenario}/${imagingId}: both searches must agree on feasibility under the shared grid`);
    if (inverse.feasible) {
      const iodineDelta = Math.abs(proposal.result.metrics.totalIodineG - inverse.prediction.iodineG);
      assert.ok(iodineDelta <= EPS, `${scenario}/${imagingId}: canonical searches disagree by ${iodineDelta} gI`);
      // The online peak surrogate is not trained on the liver dual-input kernel;
      // canonical forward selection still covers liver, while its CI is explicitly
      // outside the surrogate-validation domain.
      if (scenario !== "abdominal_liver_cta") {
        const check = verifyWithForward(inverse);
        assert.ok(check.relErr <= 0.10, `${scenario}/${imagingId}: surrogate/forward HU error ${check.relErr} exceeds 10%`);
      }
    }
    for (const value of [proposal.result.input.contrastVolumeMl, inverse.protocol?.contrastVolumeMl ?? inverse.nearestFeasible.protocol.contrastVolumeMl]) {
      assert.ok(value >= CONTRAST_VOLUME_MIN_ML && value <= CONTRAST_VOLUME_MAX_ML && Number.isInteger(value / CONTRAST_VOLUME_STEP_ML));
    }
  }
});
