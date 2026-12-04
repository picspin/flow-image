import test from "node:test";
import assert from "node:assert/strict";

import "../shared/cfd-reference-node.mjs";
import { buildReferenceCase, compareCfdRuns, evaluateAifCoupling } from "../shared/cfd-reference.mjs";

test("P5 differential: a time shift changes coupling acceptance while an identical rerun does not", () => {
  const reference = buildReferenceCase();
  assert.equal(compareCfdRuns(reference, buildReferenceCase()).pass, true);
  assert.equal(evaluateAifCoupling({ ...reference.coupling, timeOffsetS: 2.01 }).pass, false);
});

test("P5 differential: the outlet TEC peak tracks the inlet AIF timing rather than a static field", () => {
  const result = buildReferenceCase();
  assert.ok(Math.abs(result.tec.cfdPeak.timeS - result.tec.aifPeak.timeS) <= 2);
  // A static (non-transported) field would put the outlet peak at t=0.
  assert.ok(result.tec.cfdPeak.timeS > 1, "outlet peak must not be at the initial time");
});
