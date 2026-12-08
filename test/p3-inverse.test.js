import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before shared/inverse-optimize.mjs existed.
import {
  INVERSE_VERSION, INVERSE_GATE, DEFAULT_CONSTRAINTS, parseObjective,
  solveInverse, verifyWithForward, runStandardCaseSet, buildInverseReport
} from "../shared/inverse-optimize.mjs";

test("the inverse version, gate, and default constraints are pinned", () => {
  assert.equal(INVERSE_VERSION, "p3-inverse-v1");
  assert.equal(INVERSE_GATE.maxRounds, 20, "the design gate is 20 rounds");
  assert.ok(INVERSE_GATE.minHitRate > 0 && INVERSE_GATE.minHitRate <= 1);
  // The HU band and the iodine ceiling are resolved per call (from the
  // evaluation condition and body weight), so only the plateau default is pinned
  // here. The band/ceiling contract is pinned in test/weight-scaling.test.js.
  assert.ok(DEFAULT_CONSTRAINTS.minPlatformS > 0);
  assert.equal(DEFAULT_CONSTRAINTS.huMin, undefined);
  assert.equal(DEFAULT_CONSTRAINTS.maxIodineG, undefined);
});

test("parseObjective accepts a structured objective and rejects prose", () => {
  const parsed = parseObjective({ huMin: 350, huMax: 400, minPlatformS: 6, maxIodineG: 22 });
  assert.equal(parsed.huMin, 350);
  assert.equal(parsed.minPlatformS, 6);
  assert.throws(() => parseObjective("give me 350-400 HU"), /structured|object/i);
});

test("the solver returns a feasible protocol with a confidence interval for a reachable target", () => {
  const solution = solveInverse({ constraints: { huMin: 350, huMax: 400, minPlatformS: 4, maxIodineG: 30 }, rounds: 20 });
  assert.equal(solution.feasible, true, `expected feasible; got ${JSON.stringify(solution.reason ?? solution.report)}`);
  assert.ok(solution.protocol.rateMlS > 0 && solution.protocol.contrastVolumeMl > 0);
  assert.ok(solution.prediction.peakHu >= 350 && solution.prediction.peakHu <= 400, `peak ${solution.prediction.peakHu} outside target`);
  assert.ok(solution.prediction.ci.highHu > solution.prediction.ci.lowHu, "CI must have positive width");
  assert.ok(solution.prediction.ci.lowHu <= solution.prediction.peakHu && solution.prediction.peakHu <= solution.prediction.ci.highHu);
  assert.ok(solution.roundsUsed <= INVERSE_GATE.maxRounds);
});

test("the solver reports infeasible (with a nearest feasible) rather than forcing a bad protocol", () => {
  // 5000 HU is unreachable at any allowed rate/volume; the solver must not fake it.
  const solution = solveInverse({ constraints: { huMin: 5000, huMax: 6000, minPlatformS: 2, maxIodineG: 60 }, rounds: 20 });
  assert.equal(solution.feasible, false);
  assert.ok(solution.reason && solution.reason.length > 0, "infeasible solution must carry a reason");
  assert.ok(solution.nearestFeasible, "infeasible solution must carry a nearest feasible point");
  assert.ok(solution.nearestFeasible.peakHu > 0);
});

test("verifyWithForward rechecks a surrogate candidate against the full 0D forward model", () => {
  const solution = solveInverse({ constraints: { huMin: 350, huMax: 400, minPlatformS: 4, maxIodineG: 30 }, rounds: 20 });
  const verified = verifyWithForward(solution);
  assert.ok(Number.isFinite(verified.forwardPeakHu) && verified.forwardPeakHu > 0);
  assert.ok(Number.isFinite(verified.surrogatePeakHu));
  assert.ok(Number.isFinite(verified.relErr));
  // The 3D/offline recheck is the second layer; the 0D forward model is the
  // first recheck available locally, and its peak must be in the right ballpark.
  assert.ok(verified.relErr <= 0.35, `forward recheck diverged: ${verified.relErr}`);
});

test("the standard case set meets the hit-rate gate within 20 rounds", () => {
  const summary = runStandardCaseSet();
  assert.ok(summary.caseCount >= 6, `expected >= 6 standard cases, saw ${summary.caseCount}`);
  assert.ok(summary.hitRate >= INVERSE_GATE.minHitRate, `hit rate ${summary.hitRate} below gate ${INVERSE_GATE.minHitRate}`);
  assert.ok(summary.maxRoundsUsed <= INVERSE_GATE.maxRounds);
  assert.ok(summary.iodineSavingFraction > 0, "iodine saving vs baseline must be quantifiable and positive");
});

test("the inverse report is deterministic and carries the confidence/infeasible contract", () => {
  const a = buildInverseReport();
  const b = buildInverseReport();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.metadata.version, INVERSE_VERSION);
  assert.equal(a.metadata.calibrationStatus, "partially_sourced");
  assert.ok(a.standardCaseSet.caseCount >= 6);
  assert.ok(Array.isArray(a.solutions) && a.solutions.length > 0);
  for (const solution of a.solutions) {
    assert.ok(typeof solution.feasible === "boolean");
    if (solution.feasible) assert.ok(solution.prediction.ci);
    else assert.ok(solution.reason);
  }
  assert.match(a.metadata.boundary, /surrogate/i);
});
