import test from "node:test";
import assert from "node:assert/strict";

// P7 item 2 red-first sentinels: the EID-CT tube-voltage ladder moves from 20 kVp
// steps to 10 kVp steps, 70 to 140 kVp. The slider, the calibration registry, and
// every derived count follow from the one ladder definition.
import { ENERGY_LADDERS } from "../shared/spectrum.mjs";
import { IMAGING_CONDITIONS, energyLadderRange, listEnergySteps, resolveImagingConditionId } from "../shared/imaging.mjs";
import { CALIBRATION_RECORDS, calibrationSummary, getCalibrationForCondition } from "../shared/calibration-registry.mjs";
import { rankImagingConditions } from "../shared/image-quality.mjs";
import { buildEvidenceBundle } from "../shared/evidence-export.mjs";
import { createTranslator } from "../shared/i18n.mjs";
import { createDefaultInput, simulate } from "../shared/zero-d.mjs";

const EID_STEPS = [70, 80, 90, 100, 110, 120, 130, 140];

test("P7 ladder: the EID-CT ladder is 70-140 kVp in 10 kVp steps", () => {
  assert.deepEqual([...ENERGY_LADDERS.eid], EID_STEPS);
  const range = energyLadderRange("eid_wide_detector");
  assert.equal(range.unit, "kVp");
  assert.equal(range.min, 70);
  assert.equal(range.max, 140);
  assert.equal(range.step, 10, "the reported step must be 10 kVp");
  assert.equal(range.steps.length, 8, "eight 10 kVp stops from 70 to 140");
});

test("P7 ladder: every EID type offers the same 10 kVp ladder, PCCT is untouched", () => {
  for (const type of ["eid_wide_detector", "eid_dual_source"]) {
    assert.deepEqual(listEnergySteps(type).map((option) => option.value), EID_STEPS, `${type} must expose the 10 kVp ladder`);
  }
  assert.deepEqual([...ENERGY_LADDERS.pcct], [40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190], "the PCCT ladder is unchanged");
});

test("P7 ladder: every 10 kVp step is an addressable condition and 95 kVp is not", () => {
  for (const energy of EID_STEPS) {
    assert.equal(resolveImagingConditionId("eid_wide_detector", energy), `eid_wide_detector_${energy}`);
  }
  assert.throws(() => resolveImagingConditionId("eid_wide_detector", 95), /No imaging condition/i);
  assert.throws(() => resolveImagingConditionId("eid_wide_detector", 150), /No imaging condition/i);
});

test("P7 ladder: the calibration registry grows by exactly the new EID conditions", () => {
  // Five EID stops -> eight per EID type, two EID types: six new records.
  const eidRecords = CALIBRATION_RECORDS.filter((record) => record.conditionId.startsWith("eid_"));
  assert.equal(eidRecords.length, 16, "two EID types x eight 10 kVp stops");
  for (const energy of [90, 110, 130]) {
    for (const type of ["eid_wide_detector", "eid_dual_source"]) {
      const record = getCalibrationForCondition(`${type}_${energy}`);
      assert.ok(record, `${type}_${energy} must have a versioned record`);
    }
  }
  const summary = calibrationSummary();
  assert.equal(summary.total, Object.keys(IMAGING_CONDITIONS).length, "one record per imaging condition");
  // Two EID types x eight 10 kVp stops + three PCCT materials x sixteen 10 keV stops.
  assert.equal(summary.total, 16 + 48, "sixteen EID plus forty-eight PCCT conditions");
  assert.equal(summary.sourced + summary.placeholder, summary.total);
});

test("P7 ladder: the new EID conditions carry no invented slope, they stay placeholders", () => {
  // The expansion adds addressable conditions, not fabricated calibrations.
  for (const energy of [90, 110, 130]) {
    for (const type of ["eid_wide_detector", "eid_dual_source"]) {
      const record = getCalibrationForCondition(`${type}_${energy}`);
      assert.equal(record.status, "illustrative_placeholder", `${type}_${energy} has no sourced value and must say so`);
      assert.equal(record.validated, false);
    }
  }
});

test("P7 ladder: the SNR ranking and the evidence table both cover every condition", () => {
  const ranked = rankImagingConditions({ peakRoiMgMl: 3.5, evaluationId: "ccta", weightKg: 70 });
  assert.equal(ranked.length, Object.keys(IMAGING_CONDITIONS).length, "every condition must be scored");
  assert.equal(ranked.length, 64, "sixteen EID plus forty-eight PCCT conditions");
  const t = createTranslator("zh");
  const result = simulate(createDefaultInput());
  const bundle = buildEvidenceBundle({ locale: "zh", generatedAt: "2026-12-06T00:00:00.000Z", t, result, imageQuality: { assessment: null, ranked } });
  const table = bundle.tables.find((entry) => entry.id === "imageQuality.conditions");
  assert.ok(table, "the SNR table must travel in the evidence export");
  assert.equal(table.rows.length, 64, "the exported SNR table must list every condition");
});
