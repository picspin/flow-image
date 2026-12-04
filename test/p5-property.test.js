import test from "node:test";
import assert from "node:assert/strict";

import "../shared/cfd-reference-node.mjs";
import { buildReferenceCase } from "../shared/cfd-reference.mjs";

test("P5 property: outlet concentration stays finite and non-negative over the whole solve", () => {
  const result = buildReferenceCase();
  for (const point of result.tec.points) {
    assert.ok(Number.isFinite(point.timeS) && Number.isFinite(point.cfdOutletMgIml), `non-finite sample at ${point.timeS}`);
    assert.ok(point.cfdOutletMgIml >= 0, `negative outlet concentration at ${point.timeS}`);
  }
});

test("P5 property: passive straight-tube transport cannot create a peak above the inlet AIF", () => {
  const result = buildReferenceCase();
  assert.ok(result.tec.cfdPeak.value <= result.tec.aifPeak.value * (1 + 1e-6), `outlet peak ${result.tec.cfdPeak.value} exceeds inlet peak ${result.tec.aifPeak.value}`);
});
