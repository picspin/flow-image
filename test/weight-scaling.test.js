import test from "node:test";
import assert from "node:assert/strict";

// Weight-scaling repair (2026-12-07). Three approved fixes, pinned red-first:
//   1. LBW uses the James 1976 formula where it is monotone over 40-150 kg, and
//      Boer 1984 where James turns over inside that range; LBW rises with weight.
//   2. The protocol searches share one objective: feasible first, then least
//      total iodine. The inverse solver's iodine check uses the agent's real
//      concentration, not a hard-coded 0.37.
//   3. The iodine ceiling scales with body weight, max(22, 0.300 x kg).
import * as Z from "../shared/zero-d.mjs";
const { CONTRAST_AGENTS, createDefaultInput, estimateCentralBloodVolumeMl, leanBodyWeightKg, optimizeProtocol, simulate } = Z;
// Not-yet-implemented exports are looked up lazily so each test fails on its own assertion.
const leanBodyWeightMethod = (...a) => (Z.leanBodyWeightMethod ?? (() => { throw new Error("leanBodyWeightMethod not implemented"); }))(...a);
const iodineCeilingG = (...a) => (Z.iodineCeilingG ?? (() => { throw new Error("iodineCeilingG not implemented"); }))(...a);
import { DEFAULT_CONSTRAINTS, STANDARD_CASES, runStandardCaseSet, solveInverse } from "../shared/inverse-optimize.mjs";
const contrastProperties = Z.contrastProperties;

// Published James notation is 128·W²/H² (equivalently 128·(W/H)²), not
// 128·W/H²; W is kg and H is cm.
const JAMES = (sex, heightCm, weightKg) => (sex === "female" ? 1.07 : 1.10) * weightKg - (sex === "female" ? 148 : 128) * (weightKg / heightCm) ** 2;
const BOER = (sex, heightCm, weightKg) => (sex === "female" ? 0.252 * weightKg + 0.473 * heightCm - 48.3 : 0.407 * weightKg + 0.267 * heightCm - 19.2);

// James slope is 1.10 - 256*W/H^2 (male); it turns negative above ~132 kg at 175 cm,
// so the 40-150 kg range is NOT uniformly monotone under James. The selection rule is
// pinned by the test below, not by this title.
test("LBW: a 175 cm male uses James at 70 kg and Boer at 150 kg (turn-over fallback)", () => {
  assert.equal(leanBodyWeightMethod({ sex: "male", heightCm: 175, weightKg: 150 }), "boer");
  assert.equal(leanBodyWeightMethod({ sex: "male", heightCm: 175, weightKg: 70 }), "james");
  // James governs before its turnover; the 70 kg default is no longer Devine 70.3 kg.
  assert.ok(Math.abs(leanBodyWeightKg({ sex: "male", heightCm: 175, weightKg: 70 }) - JAMES("male", 175, 70)) < 1e-9);
  assert.ok(JAMES("male", 175, 150) < JAMES("male", 175, 149), "James must be rejected after it turns over inside the protected range");
});

test("LBW: the James branch is used where it is monotone over 40-150 kg (tall male)", () => {
  assert.equal(leanBodyWeightMethod({ sex: "male", heightCm: 190, weightKg: 80 }), "james");
  assert.ok(Math.abs(leanBodyWeightKg({ sex: "male", heightCm: 190, weightKg: 80 }) - JAMES("male", 190, 80)) < 1e-9);
});

test("LBW property: lean body weight rises strictly with body weight over 40-150 kg for every sex and height", () => {
  for (const sex of ["male", "female"]) {
    for (const heightCm of [150, 160, 170, 175, 180, 190]) {
      let previous = -Infinity;
      for (let weightKg = 40; weightKg <= 150; weightKg += 1) {
        const lbw = leanBodyWeightKg({ sex, heightCm, weightKg });
        assert.ok(lbw > previous, `${sex} ${heightCm} cm: LBW not increasing at ${weightKg} kg (${previous} -> ${lbw})`);
        previous = lbw;
      }
    }
  }
});

test("LBW property: the clamp keeps lean body weight between 30% of and 100% of body weight", () => {
  for (const sex of ["male", "female"]) {
    for (const heightCm of [150, 175, 195]) {
      for (let weightKg = 40; weightKg <= 150; weightKg += 5) {
        const lbw = leanBodyWeightKg({ sex, heightCm, weightKg });
        assert.ok(lbw >= 0.3 * weightKg - 1e-9 && lbw <= weightKg + 1e-9, `${sex} ${heightCm} cm ${weightKg} kg: LBW ${lbw} outside the clamp`);
      }
    }
  }
});

test("LBW: the central blood volume follows the corrected lean body weight, not Devine", () => {
  const patient = { sex: "male", heightCm: 175, weightKg: 70, cbvBasis: "LBW" };
  assert.ok(Math.abs(estimateCentralBloodVolumeMl(patient) - 15 * JAMES("male", 175, 70)) < 1e-6);
  // The BSA basis stays available and unchanged.
  assert.ok(estimateCentralBloodVolumeMl({ ...patient, cbvBasis: "BSA" }) > 0);
});

test("iodine ceiling: max(22, 0.300 x kg), with 22 gI as the 70 kg reference", () => {
  assert.equal(iodineCeilingG({ weightKg: 55 }), 22);
  assert.equal(iodineCeilingG({ weightKg: 70 }), 22);
  assert.ok(Math.abs(iodineCeilingG({ weightKg: 90 }) - 27) < 1e-9);
  assert.ok(Math.abs(iodineCeilingG({ weightKg: 110 }) - 33) < 1e-9);
});

test("iodine ceiling property: the ceiling never decreases with body weight", () => {
  let previous = -Infinity;
  for (let weightKg = 40; weightKg <= 150; weightKg += 1) {
    const ceiling = iodineCeilingG({ weightKg });
    assert.ok(ceiling >= previous, `ceiling fell at ${weightKg} kg`);
    previous = ceiling;
  }
});

test("iodine ceiling: a patient-weight solve uses the parameterized ceiling when the objective omits one", () => {
  const solution = solveInverse({
    constraints: { huMin: 350, huMax: 400, minPlatformS: 4 },
    patient: { ...createDefaultInput().patient, weightKg: 110 }
  });
  assert.ok(Math.abs(solution.constraints.maxIodineG - 33) < 1e-9, `expected the 110 kg ceiling, saw ${solution.constraints.maxIodineG}`);
});

test("standard case set: explicit per-case ceilings and the 22.2 gI baseline are unchanged", () => {
  assert.deepEqual(STANDARD_CASES.map((c) => c.constraints.maxIodineG), [22, 20, 30, 18, 20, 30, 60]);
  const summary = runStandardCaseSet();
  assert.equal(summary.baselineIodineG, 22.2);
});

test("inverse iodine check: the concentration is the current agent's, not a hard-coded 0.37", () => {
  const agentId = "visipaque_320";
  const agentRecord = CONTRAST_AGENTS[agentId];
  // The catalog declares iodine concentration before osmolality; use that first
  // concentration-like numeric field as the solver does, rather than 0.37.
  const conc = Object.values(agentRecord).find((v) => typeof v === "number" && v >= 250 && v <= 450);
  const solution = solveInverse({
    constraints: { huMin: 180, huMax: 250, minPlatformS: 0, maxIodineG: 30 },
    agentId
  });
  assert.equal(solution.feasible, true, "the agent-specific search must still find a protocol");
  assert.ok(Math.abs(solution.prediction.iodineG - solution.protocol.contrastVolumeMl * conc / 1000) < 1e-9, "reported iodine must use the agent's real concentration");
  assert.notEqual(conc, 370, "this agent must differ from the old hard-coded 370 mgI/mL");
  assert.ok(CONTRAST_AGENTS[agentId]);
});

test("inverse objective: the solver keeps searching after the first feasible hit and reports the least-iodine feasible protocol", () => {
  const solution = solveInverse({ constraints: { huMin: 325, huMax: 375, minPlatformS: 4, maxIodineG: 30 } });
  assert.equal(solution.feasible, true);
  const feasibleIodines = solution.history.filter((record) => record.feasible).map((record) => record.forward.iodineG);
  assert.ok(feasibleIodines.length >= 1);
  assert.ok(Math.abs(solution.prediction.iodineG - Math.min(...feasibleIodines)) < 1e-9, "the reported protocol must be the least-iodine feasible one");
});

test("protocol objective: optimizeProtocol returns a feasible protocol and no feasible candidate has less iodine", () => {
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" };
  const proposal = optimizeProtocol(input, { targetHu: 350, minimumPlatformS: 4 });
  const m = proposal.result.metrics;
  const low = 325; const high = 375; // evaluation-free target: target +/- 25 HU
  assert.ok(m.peakHu >= low && m.peakHu <= high, `peak ${m.peakHu} outside the band`);
  assert.ok(proposal.pressureOk, "the chosen protocol must pass the pressure gate");
  let best = Infinity;
  for (const rateMlS of [3, 3.5, 4, 4.5, 5, 5.5, 6]) {
    for (let contrastVolumeMl = 20; contrastVolumeMl <= 90; contrastVolumeMl += 1) {
      const r = simulate({ ...input, rateMlS, contrastVolumeMl, durationS: 70 });
      const plateau = r.points.filter((p) => p.hu >= low).length * (r.points[1].tS - r.points[0].tS);
      const ok = r.metrics.peakHu >= low && r.metrics.peakHu <= high && plateau >= 4 - 1e-9 && r.metrics.contrastPressure.totalPsi <= 300 + 1e-5;
      if (ok) best = Math.min(best, r.metrics.totalIodineG);
    }
  }
  assert.ok(m.totalIodineG <= best + 1e-9, `optimizeProtocol chose ${m.totalIodineG} gI but ${best} gI is feasible`);
});

test("protocol objective: least-rate candidate is feasible and no feasible candidate uses a lower flow", () => {
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" };
  const proposal = optimizeProtocol(input, { targetHu: 350, minimumPlatformS: 4, objective: "least_rate" });
  assert.equal(proposal.feasible, true);
  const m = proposal.result.metrics;
  assert.ok(m.peakHu >= 325 && m.peakHu <= 375);
  assert.ok(proposal.platformS >= 4 - 1e-9);
  assert.ok(proposal.pressureOk);
  let lowestRate = Infinity;
  for (const rateMlS of [3, 3.5, 4, 4.5, 5, 5.5, 6]) {
    for (let contrastVolumeMl = 20; contrastVolumeMl <= 90; contrastVolumeMl += 1) {
      const r = simulate({ ...input, rateMlS, contrastVolumeMl, durationS: 70 });
      const plateau = r.points.filter((p) => p.hu >= 325).length * (r.points[1].tS - r.points[0].tS);
      const ok = r.metrics.peakHu >= 325 && r.metrics.peakHu <= 375 && plateau >= 4 - 1e-9
        && r.metrics.contrastPressure.totalPsi <= 300 + 1e-5 && r.metrics.totalIodineG <= 22 + 1e-9;
      if (ok) lowestRate = Math.min(lowestRate, rateMlS);
    }
  }
  assert.equal(proposal.result.input.rateMlS, lowestRate);
  assert.throws(() => optimizeProtocol(input, { objective: "fastest" }), /least_iodine or least_rate/);
});

// The UI default path is PCCT CdTe 70 keV (createDefaultInput), not the EID
// condition the scenario map used to hard-code. Both searches must agree there.
test("differential (UI default path): optimizeProtocol and solveInverse agree on PCCT with the evaluation band", () => {
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" };
  assert.equal(input.imagingId, "pcct_cdte_70", "the default UI imaging condition must be the one under test");
  const protocol = optimizeProtocol(input, { targetHu: 350, minimumPlatformS: 4 });
  // The inverse takes the caller's imaging and the evaluation condition's band
  // (CCTA declares only a 350 HU target, so its band is target +/-25 HU).
  const inverse = solveInverse({ patient: input.patient, scenario: "ccta", imagingId: input.imagingId });
  assert.equal(inverse.constraints.huMin, 325);
  assert.equal(inverse.constraints.huMax, 375);
  const peak = protocol.result.metrics.peakHu;
  assert.ok(peak >= 325 && peak <= 375, `optimizeProtocol peak ${peak} outside the shared band`);
  assert.equal(inverse.feasible, true, "both searches must find a feasible protocol on the UI default path");
  const a = protocol.result.metrics.totalIodineG; const b = inverse.prediction.iodineG;
  const tolerance = Math.max(0.10 * Math.max(a, b), 2);
  assert.ok(Math.abs(a - b) <= tolerance, `iodine disagrees: optimizeProtocol ${a} gI vs solveInverse ${b} gI (tolerance ${tolerance} gI)`);
});

test("inverse imaging follows the caller, not a hard-coded EID condition", () => {
  const patient = createDefaultInput().patient;
  const eid = solveInverse({ patient, scenario: "ccta", imagingId: "eid_wide_detector_120" });
  const pcct = solveInverse({ patient, scenario: "ccta", imagingId: "pcct_cdte_70" });
  assert.equal(eid.feasible && pcct.feasible, true);
  // The two imaging chains have different HU-per-mgI slopes, so the least-iodine
  // protocol must differ; if the imaging were still hard-coded they would match.
  assert.notEqual(eid.prediction.iodineG, pcct.prediction.iodineG);
});

test("differential (EID path): optimizeProtocol and solveInverse still agree within max(10%, 2 gI)", () => {
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta", imagingId: "eid_wide_detector_120" };
  const protocol = optimizeProtocol(input, { targetHu: 350, minimumPlatformS: 4 });
  const inverse = solveInverse({ constraints: { huMin: 325, huMax: 375, minPlatformS: 4 }, patient: input.patient, scenario: "ccta", imagingId: input.imagingId });
  assert.equal(protocol.result.metrics.peakHu >= 325 && protocol.result.metrics.peakHu <= 375, true);
  assert.equal(inverse.feasible, true, "both searches must find a feasible protocol on the same input");
  const a = protocol.result.metrics.totalIodineG; const b = inverse.prediction.iodineG;
  const tolerance = Math.max(0.10 * Math.max(a, b), 2);
  assert.ok(Math.abs(a - b) <= tolerance, `iodine disagrees: optimizeProtocol ${a} gI vs solveInverse ${b} gI (tolerance ${tolerance} gI)`);
});

// UI default path (PCCT + 325-375 band) across the scaling table: both searches
// feasible, iodine within max(10%, 2 gI), and 110 kg no longer infeasible.
test("scaling table (UI default path): 55/70/90/110 kg agree and 110 kg is feasible", () => {
  const base = createDefaultInput();
  for (const weightKg of [55, 70, 90, 110]) {
    const input = { ...base, scenario: "ccta", evaluationId: "ccta", patient: { ...base.patient, weightKg } };
    const protocol = optimizeProtocol(input, { targetHu: 350, minimumPlatformS: 4 });
    const inverse = solveInverse({ patient: input.patient, scenario: "ccta", imagingId: input.imagingId });
    assert.equal(inverse.feasible, true, `${weightKg} kg: the inverse must be feasible on the UI default path`);
    const a = protocol.result.metrics.totalIodineG; const b = inverse.prediction.iodineG;
    const tolerance = Math.max(0.10 * Math.max(a, b), 2);
    assert.ok(Math.abs(a - b) <= tolerance, `${weightKg} kg: optimizeProtocol ${a} gI vs solveInverse ${b} gI (tolerance ${tolerance} gI)`);
  }
});

test("DEFAULT_CONSTRAINTS omits the iodine cap so the weight-scaled fallback governs", () => {
  assert.equal(DEFAULT_CONSTRAINTS.maxIodineG, undefined);
  const solution = solveInverse({ patient: createDefaultInput().patient });
  assert.equal(solution.constraints.maxIodineG, 22, "the 70 kg reference ceiling must still resolve to 22 gI");
});
