import test from "node:test";
import assert from "node:assert/strict";

import { FOUR_D_FLOW_ANCHOR_VERSION, FOUR_D_FLOW_ANCHORS, fourDFlowCoInput, getFourDFlowAnchor } from "../shared/four-d-flow-anchors.mjs";

test("P6 4D-flow anchors are published provenance rather than a new solver", () => {
  assert.equal(FOUR_D_FLOW_ANCHOR_VERSION, "p6-4d-flow-anchors-v1");
  assert.ok(FOUR_D_FLOW_ANCHORS.length >= 3);
  for (const anchor of FOUR_D_FLOW_ANCHORS) {
    assert.match(anchor.doi, /^10\./);
    assert.match(anchor.pmid, /^\d{6,9}$/);
    assert.match(anchor.acquisition, /4D|flow/i);
    assert.match(`${anchor.use} ${anchor.limitations}`, /boundary|inlet|outlet|branch/i);
    assert.ok(anchor.limitations.length > 20, `${anchor.id} must carry a limitation`);
  }
});

test("P6 4D-flow anchors expose head-neck and abdominal outlet distributions", () => {
  const arch = getFourDFlowAnchor("gallo_2012_arch_branches");
  assert.equal(arch.outlets.brachiocephalicFraction, 0.134);
  assert.equal(arch.outlets.leftCommonCarotidFraction, 0.106);
  assert.equal(arch.outlets.leftSubclavianFraction, 0.120);
  assert.equal(arch.outlets.descendingAortaFraction, 0.640);
  const abdominal = getFourDFlowAnchor("wentland_2013_abdominal_renal");
  assert.ok(abdominal.outlets.bilateralRenalFraction > 0.4);
  assert.ok(abdominal.outlets.infrarenalAortaFraction > 0.5);
});

test("P6 only builds a CO input where the source supports it", () => {
  const healthy = fourDFlowCoInput("berhane_2020_healthy_thoracic");
  assert.ok(healthy.coLMin > 4 && healthy.coLMin < 6);
  assert.match(healthy.source, /^published_4d_flow:/);
  assert.throws(() => fourDFlowCoInput("wentland_2013_abdominal_renal"), /no reported or derived cardiac output/);
});
