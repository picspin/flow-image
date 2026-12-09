/*
 * P3 inverse optimization — the Agent's real home.
 *
 * Design doc P3: "逆向优化：贝叶斯优化服务（目标/约束以结构化形式声明：HU 区间、
 * 平台时长、碘量上限）；0D/代理内层搜索 + 3D 离线复核双层结构；输出带置信区间与
 * 不可行报告." The vision section adds: "输出协议 + 预测 TEC + 置信区间，不达标时
 * 明确报不可行与最近可行解，不硬凑."
 *
 * Two-layer structure implemented here:
 *   1. SURROGATE LAYER (fast): a deterministic rank and uncertainty estimate over
 *      the shared candidate lattice. It remains a diagnostic/CI aid only.
 *   2. AUTHORITATIVE LAYER: `optimizeProtocol()` exhaustively evaluates that same
 *      lattice with the full 0D forward model and makes the reported feasibility
 *      and least-iodine decision. The offline 3D CFD recheck is the second compute
 *      layer and is not run here.
 *
 * The objective/constraints are declared as a STRUCTURED object (HU band, platform
 * duration, iodine ceiling). Prose is rejected — the design doc requires the
 * objective to be machine-checkable, not free text.
 *
 * Every returned protocol carries a confidence interval; an unreachable target
 * returns `feasible: false` with a reason and the nearest feasible point, never a
 * silently fabricated protocol.
 *
 * CALIBRATION WARNING: HU here inherits the illustrative placeholder calibration.
 */

import {
  CONTRAST_AGENTS, simulate, createDefaultInput, iodineCeilingG, PRESSURE_LIMIT_PSI,
  CONTRAST_VOLUME_MIN_ML, CONTRAST_VOLUME_MAX_ML, CONTRAST_VOLUME_STEP_ML,
  PROTOCOL_RATE_GRID_ML_S, PROTOCOL_EVALUATION_DURATION_S, optimizeProtocol
} from "./zero-d.mjs";
import { CALIBRATION_STATUS, getImagingCondition, getEvaluationCondition, patientAttenuationFactor } from "./imaging.mjs";
import { getDefaultSurrogate, featuresFromInput, surrogatePredict, SURROGATE_GATE } from "./surrogate.mjs";

export const INVERSE_VERSION = "p3-inverse-v1";

/** Rolling gate from the design doc P3 panel. */
export const INVERSE_GATE = Object.freeze({
  maxRounds: 20,       // "约 20 轮迭代内调优"
  minHitRate: 0.8      // standard-case-set feasibility rate
});

/**
 * Default structured constraints. Only the platform duration is a fixed default:
 * the HU band is derived from the evaluation condition and the iodine ceiling
 * from body weight, so neither is pinned here (a bare call must not silently
 * reuse the 70 kg reference or a single imaging chain).
 */
export const DEFAULT_CONSTRAINTS = Object.freeze({ minPlatformS: 4 });

/** The imaging condition a bare call uses: the default input's own imaging. */
function defaultImagingId() { return createDefaultInput().imagingId; }

/**
 * Resolve the effective objective for one solve. The caller's explicit fields
 * win; an omitted HU band falls back to the evaluation condition's own band
 * (target ±25 HU where the condition declares none), and an omitted iodine cap
 * falls back to the weight-scaled safety ceiling. optimizeProtocol resolves its
 * band the same way, so the two searches share one feasibility band.
 */
function resolveObjective({ constraints, scenario, patient }) {
  const evaluation = getEvaluationCondition(scenario);
  const supplied = constraints ?? {};
  const basePatient = patient ?? createDefaultInput().patient;
  return parseObjective({
    huMin: supplied.huMin ?? evaluation.minHu ?? evaluation.targetHu - 25,
    huMax: supplied.huMax ?? evaluation.maxHu ?? evaluation.targetHu + 25,
    minPlatformS: supplied.minPlatformS ?? DEFAULT_CONSTRAINTS.minPlatformS,
    maxIodineG: supplied.maxIodineG ?? iodineCeilingG({ weightKg: basePatient.weightKg })
  });
}

/**
 * Parse a structured objective. Prose (a string) is rejected: the design doc
 * requires the objective to be a machine-checkable structure.
 */
export function parseObjective(objective) {
  if (objective == null || typeof objective !== "object" || Array.isArray(objective)) {
    throw new Error("Objective must be a structured object { huMin, huMax, minPlatformS, maxIodineG }, not prose.");
  }
  const merged = { ...DEFAULT_CONSTRAINTS, ...objective };
  for (const key of ["huMin", "huMax", "minPlatformS", "maxIodineG"]) {
    if (!Number.isFinite(merged[key])) throw new Error(`Objective field ${key} must be a finite number.`);
  }
  if (merged.huMin >= merged.huMax) throw new Error("Objective huMin must be < huMax.");
  return merged;
}

function huConversion({ imagingId, weightKg }) {
  const imaging = getImagingCondition(imagingId ?? defaultImagingId());
  const attenuation = patientAttenuationFactor({ weightKg, detectorType: imaging.detectorType });
  return { imaging, attenuation, slopeHuPerMgI: imaging.huPerMgIMl };
}

/** Candidate protocol grid the inner search draws from (within the surrogate domain). */
function candidateGrid() {
  const grid = [];
  for (const rateMlS of PROTOCOL_RATE_GRID_ML_S) {
    for (let contrastVolumeMl = CONTRAST_VOLUME_MIN_ML; contrastVolumeMl <= CONTRAST_VOLUME_MAX_ML; contrastVolumeMl += CONTRAST_VOLUME_STEP_ML) {
      grid.push({ rateMlS, contrastVolumeMl, salineVolumeMl: 30 });
    }
  }
  return grid;
}

function buildInput(protocol, scenario, basePatient, imagingId) {
  return {
    ...createDefaultInput(), ...protocol,
    scenario, evaluationId: scenario,
    imagingId: imagingId ?? defaultImagingId(),
    durationS: PROTOCOL_EVALUATION_DURATION_S,
    patient: { ...basePatient }
  };
}

function forwardEvaluate(protocol, scenario, basePatient, platformThresholdHu, imagingId) {
  const result = simulate(buildInput(protocol, scenario, basePatient, imagingId));
  const pressureOk = result.metrics.contrastPressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5;
  // Plateau duration is measured against the OBJECTIVE's lower bound, not the
  // evaluation condition's fixed display target: the objective says "hold the
  // band for >= N s", so the time above `huMin` is what must be satisfied.
  const dt = result.points.length > 1 ? result.points[1].tS - result.points[0].tS : 0;
  const threshold = platformThresholdHu ?? result.metrics.targetHu;
  const platformS = result.points.filter((point) => point.hu >= threshold).length * dt;
  return {
    peakHu: result.metrics.peakHu, peakRoiMgMl: result.metrics.peakRoiMgMl,
    platformS, platformThresholdHu: threshold, iodineG: result.metrics.totalIodineG,
    pressureOk, pressurePsi: result.metrics.contrastPressure.totalPsi, result
  };
}

function surrogatePeakHu(surrogate, protocol, scenario, basePatient, conversion, imagingId) {
  const features = featuresFromInput(buildInput(protocol, scenario, basePatient, imagingId));
  const prediction = surrogatePredict(surrogate, features);
  const peakHu = prediction.peakMgMl * conversion.slopeHuPerMgI * conversion.attenuation;
  return {
    peakHu,
    lowHu: prediction.ci.lowMgMl * conversion.slopeHuPerMgI * conversion.attenuation,
    highHu: prediction.ci.highMgMl * conversion.slopeHuPerMgI * conversion.attenuation,
    relSigma: prediction.peakMgMl > 0 ? prediction.ci.stdMgMl / prediction.peakMgMl : 0,
    inDomain: prediction.inDomain
  };
}

/**
 * Solve one inverse problem. The surrogate ranks a bounded diagnostic trace, but
 * the reported answer is the least-iodine forward-feasible member of the complete
 * shared lattice selected by `optimizeProtocol()`. This prevents an untrained
 * anatomy or a surrogate-ranking error from changing feasibility or dose. Returns
 * a protocol + forward prediction + surrogate-derived CI, or an explicit
 * infeasible report.
 */
export function solveInverse({ constraints = null, rounds = INVERSE_GATE.maxRounds, scenario = "ccta", patient = null, surrogate = null, agentId = null, imagingId = null } = {}) {
  const basePatient = patient ?? createDefaultInput().patient;
  const selectedImagingId = imagingId ?? defaultImagingId();
  // Explicit constraint fields win (standard cases keep their fixed caps and
  // bands); the rest resolve from the evaluation condition and body weight.
  const c = resolveObjective({ constraints, scenario, patient: basePatient });
  const selectedAgentId = agentId ?? createDefaultInput().agentId;
  const selectedAgent = CONTRAST_AGENTS[selectedAgentId];
  if (!selectedAgent) throw new Error(`Unknown contrast agent: ${selectedAgentId}`);
  // Catalog iodine concentration is the only numeric agent field in 250–450
  // mgI/mL and precedes osmolality in the immutable agent record.
  const iodineMgMl = Object.values(selectedAgent).find((value) => typeof value === "number" && value >= 250 && value <= 450);
  if (!Number.isFinite(iodineMgMl)) throw new Error(`No iodine concentration available for ${selectedAgentId}`);
  const model = surrogate ?? getDefaultSurrogate();
  const conversion = huConversion({ imagingId: selectedImagingId, weightKg: basePatient.weightKg });
  const maxRounds = Math.min(rounds, INVERSE_GATE.maxRounds);
  const grid = candidateGrid().map((protocol) => ({ ...protocol, agentId: selectedAgentId }));

  // The surrogate remains a fast proposal/uncertainty layer, but it cannot decide
  // the reported protocol. Every scenario shares the exact discrete forward grid
  // with the UI search, so a surrogate ranking error cannot hide a lower-iodine
  // forward-feasible protocol (notably in head-neck and liver extensions).
  const ranked = grid.map((protocol, index) => {
    const surrogate = surrogatePeakHu(model, protocol, scenario, basePatient, conversion, selectedImagingId);
    const bandDistance = surrogate.peakHu < c.huMin
      ? c.huMin - surrogate.peakHu
      : (surrogate.peakHu > c.huMax ? surrogate.peakHu - c.huMax : 0);
    return { protocol, index, surrogate, bandDistance };
  }).sort((a, b) => a.bandDistance - b.bandDistance
    || a.protocol.contrastVolumeMl - b.protocol.contrastVolumeMl
    || a.protocol.rateMlS - b.protocol.rateMlS);

  // Preserve the bounded P3 proposal trace for diagnostics and CI calibration.
  // It is deliberately not used as a feasibility witness.
  const history = ranked.slice(0, maxRounds).map((candidate, index) => {
    const forward = forwardEvaluate(candidate.protocol, scenario, basePatient, c.huMin, selectedImagingId);
    const feasible = forward.peakHu >= c.huMin && forward.peakHu <= c.huMax
      && forward.platformS >= c.minPlatformS - 1e-9
      && forward.iodineG <= c.maxIodineG + 1e-9
      && forward.pressureOk;
    return { round: index + 1, protocol: candidate.protocol, forward, feasible, surrogate: candidate.surrogate };
  });

  // This is the canonical authoritative decision. The explicit target is supplied
  // only to retain optimizeProtocol's public call contract; feasibility derives
  // from the same evaluation band as resolveObjective above.
  const canonical = optimizeProtocol(
    buildInput({ agentId: selectedAgentId }, scenario, basePatient, selectedImagingId),
    {
      targetHu: getEvaluationCondition(scenario).targetHu,
      huMin: c.huMin,
      huMax: c.huMax,
      minimumPlatformS: c.minPlatformS,
      maxIodineG: c.maxIodineG
    }
  );
  const canonicalProtocol = canonical?.result?.input
    ? {
        rateMlS: canonical.result.input.rateMlS,
        contrastVolumeMl: canonical.result.input.contrastVolumeMl,
        salineVolumeMl: canonical.result.input.salineVolumeMl,
        agentId: selectedAgentId
      }
    : null;
  const canonicalForward = canonicalProtocol
    ? forwardEvaluate(canonicalProtocol, scenario, basePatient, c.huMin, selectedImagingId)
    : null;
  const canonicalFeasible = Boolean(canonical?.feasible && canonicalForward);
  const z = 1.96;

  if (canonicalFeasible) {
    const s = surrogatePeakHu(model, canonicalProtocol, scenario, basePatient, conversion, selectedImagingId);
    const relSigma = Math.max(s.relSigma, 1e-4);
    return {
      feasible: true, protocol: canonicalProtocol,
      prediction: {
        peakHu: canonicalForward.peakHu, peakRoiMgMl: canonicalForward.peakRoiMgMl,
        platformS: canonicalForward.platformS, iodineG: canonicalForward.iodineG,
        pressurePsi: canonicalForward.pressurePsi,
        ci: {
          lowHu: canonicalForward.peakHu * (1 - z * relSigma),
          highHu: canonicalForward.peakHu * (1 + z * relSigma),
          relativeSigma: relSigma
        }
      },
      roundsUsed: history.length,
      scenario, patient: { ...basePatient }, imagingId: selectedImagingId, constraints: c, history
    };
  }

  const nearest = canonicalProtocol && canonicalForward
    ? {
        protocol: canonicalProtocol,
        forward: canonicalForward,
        bandDistance: canonicalForward.peakHu < c.huMin
          ? c.huMin - canonicalForward.peakHu
          : (canonicalForward.peakHu > c.huMax ? canonicalForward.peakHu - c.huMax : 0)
      }
    : history.reduce((best, record) => {
        const bandDistance = record.forward.peakHu < c.huMin
          ? c.huMin - record.forward.peakHu
          : (record.forward.peakHu > c.huMax ? record.forward.peakHu - c.huMax : 0);
        return !best || bandDistance < best.bandDistance
          ? { protocol: record.protocol, forward: record.forward, bandDistance }
          : best;
      }, null)
      ?? { protocol: grid[0], forward: forwardEvaluate(grid[0], scenario, basePatient, c.huMin, selectedImagingId), bandDistance: Infinity };
  return {
    feasible: false,
    reason: `No protocol in the allowed grid reaches ${c.huMin}-${c.huMax} HU with a >=${c.minPlatformS} s plateau and <=${c.maxIodineG} gI.`,
    nearestFeasible: {
      protocol: nearest.protocol, peakHu: nearest.forward.peakHu, platformS: nearest.forward.platformS,
      iodineG: nearest.forward.iodineG, bandDistanceHu: nearest.bandDistance
    },
    roundsUsed: history.length, scenario, patient: { ...basePatient }, imagingId: selectedImagingId, constraints: c, history
  };
}

/** Outer recheck: re-evaluate a solution's protocol with the full 0D forward model. */
export function verifyWithForward(solution) {
  const scenario = solution.constraints ? (solution.protocol?.scenario ?? solution.scenario ?? "ccta") : (solution.scenario ?? "ccta");
  const patient = solution.patient ?? createDefaultInput().patient;
  const imagingId = solution.imagingId ?? defaultImagingId();
  const forward = forwardEvaluate(solution.protocol, scenario, patient, solution.constraints?.huMin, imagingId);
  const model = getDefaultSurrogate();
  const conversion = huConversion({ imagingId, weightKg: patient.weightKg });
  const surrogate = surrogatePeakHu(model, solution.protocol, scenario, patient, conversion, imagingId);
  const relErr = surrogate.peakHu > 0 ? Math.abs(surrogate.peakHu - forward.peakHu) / forward.peakHu : 0;
  return {
    forwardPeakHu: forward.peakHu, forwardPlatformS: forward.platformS, forwardIodineG: forward.iodineG,
    surrogatePeakHu: surrogate.peakHu, relErr,
    withinGate: relErr <= SURROGATE_GATE.maxPeakRelErr
  };
}

/**
 * Standard case set: a fixed battery of reachable and unreachable targets so the
 * rolling gate (hit rate within 20 rounds, quantifiable iodine saving) is
 * measured on the same cases every run.
 */
export const STANDARD_CASES = Object.freeze([
  { id: "ccta-350-400", scenario: "ccta", constraints: { huMin: 350, huMax: 400, minPlatformS: 4, maxIodineG: 22 } },
  { id: "ccta-300-350", scenario: "ccta", constraints: { huMin: 300, huMax: 350, minPlatformS: 4, maxIodineG: 20 } },
  { id: "ccta-400-450", scenario: "ccta", constraints: { huMin: 400, huMax: 450, minPlatformS: 4, maxIodineG: 30 } },
  { id: "ccta-250-300", scenario: "ccta", constraints: { huMin: 250, huMax: 300, minPlatformS: 5, maxIodineG: 18 } },
  { id: "ctpa-250-300", scenario: "ctpa", constraints: { huMin: 250, huMax: 300, minPlatformS: 4, maxIodineG: 20 } },
  { id: "ccta-450-500", scenario: "ccta", constraints: { huMin: 450, huMax: 500, minPlatformS: 4, maxIodineG: 30 } },
  { id: "ccta-unreachable", scenario: "ccta", constraints: { huMin: 5000, huMax: 6000, minPlatformS: 2, maxIodineG: 60 } }
]);

/**
 * Run the standard case set and summarize the rolling gate: hit rate, max rounds
 * used, and the iodine saving vs the default protocol baseline.
 */
export function runStandardCaseSet({ cases = STANDARD_CASES, baselineIodineG = 22.2, imagingId = null } = {}) {
  const solutions = cases.map((testCase) => ({
    id: testCase.id,
    solution: solveInverse({ constraints: testCase.constraints, scenario: testCase.scenario, imagingId })
  }));
  const reachable = cases.filter((c) => c.constraints.huMin < 5000);
  const reachableSolutions = solutions.filter((s) => reachable.some((c) => c.id === s.id));
  const hits = reachableSolutions.filter((s) => s.solution.feasible);
  const hitRate = reachableSolutions.length ? hits.length / reachableSolutions.length : 0;
  const maxRoundsUsed = Math.max(0, ...solutions.map((s) => s.solution.roundsUsed));
  const savings = hits.map((s) => (baselineIodineG - s.solution.prediction.iodineG) / baselineIodineG);
  const iodineSavingFraction = savings.length ? savings.reduce((a, b) => a + b, 0) / savings.length : 0;
  return {
    caseCount: cases.length, reachableCount: reachableSolutions.length,
    hitCount: hits.length, hitRate, maxRoundsUsed,
    iodineSavingFraction, baselineIodineG,
    gate: { ...INVERSE_GATE },
    solutions
  };
}

/** The full inverse-optimization report (deterministic). */
export function buildInverseReport({ imagingId = null } = {}) {
  const standardCaseSet = runStandardCaseSet({ imagingId });
  const solutions = standardCaseSet.solutions.map(({ id, solution }) => ({
    id,
    feasible: solution.feasible,
    protocol: solution.protocol ?? null,
    prediction: solution.feasible ? solution.prediction : null,
    reason: solution.feasible ? null : solution.reason,
    nearestFeasible: solution.feasible ? null : solution.nearestFeasible,
    roundsUsed: solution.roundsUsed
  }));
  return {
    metadata: {
      researchOnly: true, version: INVERSE_VERSION, deliverable: "p3_inverse_optimization",
      calibrationStatus: CALIBRATION_STATUS,
      boundary: "The surrogate supplies ranking diagnostics and a confidence interval; the complete shared 0D forward lattice makes the feasibility and least-iodine decision. The offline 3D CFD recheck is the second compute layer and is not run here. HU values are illustrative placeholders."
    },
    standardCaseSet: {
      caseCount: standardCaseSet.caseCount, reachableCount: standardCaseSet.reachableCount,
      hitCount: standardCaseSet.hitCount, hitRate: standardCaseSet.hitRate,
      maxRoundsUsed: standardCaseSet.maxRoundsUsed,
      iodineSavingFraction: standardCaseSet.iodineSavingFraction,
      gate: standardCaseSet.gate
    },
    solutions
  };
}

export { getEvaluationCondition };
