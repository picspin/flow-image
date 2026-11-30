import assert from "node:assert/strict";
import { createDefaultInput, optimizeProtocol, simulate } from "../shared/zero-d.mjs";

const base = createDefaultInput();
for (const scenario of ["ccta", "ctpa"]) {
  const input = { ...base, scenario, evaluationId: scenario };
  const result = simulate(input);
  assert.ok(result.points.length > 100, `${scenario}: expected time series`);
  assert.ok(result.metrics.peakHu > 0, `${scenario}: expected positive enhancement`);
  assert.ok(result.metrics.contrastPressure.totalPsi <= 300.0001, `${scenario}: pressure hard gate`);
  const proposal = optimizeProtocol(input, { targetHu: result.metadata.evaluation.targetHu, minimumPlatformS: 2 });
  assert.ok(proposal?.result?.points?.length > 0, `${scenario}: inverse preview`);
}
console.log("E2E smoke PASS: CCTA + CTPA model, pressure gate, curves, and inverse preview.");
