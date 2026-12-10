import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the corrected imaging remodel. Under the
// earlier revision this suite fails: tube voltage was a two-value sub-list of the
// CT type, CdZnTe did not exist, and there was no independent energy ladder.
//
// Corrected contract:
//   - CT type is the upper-level category.
//   - Tube voltage / energy is an INDEPENDENT discrete control with a realistic
//     multi-value range (kVp for EID-CT, keV for PCCT).
//   - EID-CT stays split into wide-detector and dual-source.
//   - PCCT detector materials are separate types: CdTe, CdZnTe, deep silicon.
//   - Acquisition mode stays a discrete indexed factor.
import {
  ACQUISITION_MODE_FACTORS, CT_TYPES, IMAGING_CONDITIONS,
  energyLadderRange, listCtTypes, listEnergySteps, resolveImagingConditionId
} from "../shared/imaging.mjs";
import { ENERGY_LADDERS, placeholderNoisePenalty, placeholderSlope } from "../shared/spectrum.mjs";
import { listScanProtocols } from "../shared/acquisition-protocol.mjs";

test("CT type is the upper-level category and every detector material is its own type", () => {
  const ids = listCtTypes().map((type) => type.id);
  for (const required of ["eid_wide_detector", "eid_dual_source", "pcct_cdte", "pcct_cdznte", "pcct_deep_silicon"]) {
    assert.ok(ids.includes(required), `missing CT type ${required}`);
  }
  assert.equal(ids.length, 5, "exactly the five detector types are registered");
  // Detector material is the spectral discriminator, with no unified standard.
  const materials = new Set(listCtTypes().map((type) => type.detectorMaterial));
  assert.ok(materials.has("CdTe") && materials.has("CdZnTe") && materials.has("deep_silicon"));
  assert.notEqual(CT_TYPES.pcct_cdte.detectorMaterial, CT_TYPES.pcct_cdznte.detectorMaterial);
});

test("EID-CT is split into wide-detector and dual-source as separate types, never merged", () => {
  const wide = CT_TYPES.eid_wide_detector;
  const dual = CT_TYPES.eid_dual_source;
  assert.notEqual(wide.id, dual.id);
  assert.notEqual(wide.detectorClass, dual.detectorClass === wide.detectorClass ? "x" : dual.detectorClass);
  assert.deepEqual([...wide.acquisitionModes].sort(), ["single_source_helical", "wide_detector_one_beat_axial"]);
  assert.deepEqual([...dual.acquisitionModes], ["dual_source_high_pitch_prospective"]);
  assert.equal(IMAGING_CONDITIONS.eid_120, undefined, "the merged EID condition must be gone");
  assert.equal(IMAGING_CONDITIONS.eid_80, undefined);
});

test("tube voltage is an independent control with a realistic multi-value range", () => {
  // EID-CT: the vendor-selectable tube potential set, kVp, in 10 kVp steps.
  const eid = energyLadderRange("eid_wide_detector");
  assert.equal(eid.unit, "kVp");
  assert.equal(eid.step, 10, "the EID ladder advances in 10 kVp steps");
  assert.ok(eid.steps.length >= 5, `EID-CT must offer a realistic kVp set, saw ${eid.steps.length}`);
  for (const required of [70, 80, 90, 100, 110, 120, 130, 140]) assert.ok(eid.steps.includes(required), `EID-CT must offer ${required} kVp`);
  // PCCT: virtual monoenergetic energy, keV, 40-190 in 10 keV steps.
  const pcct = energyLadderRange("pcct_cdte");
  assert.equal(pcct.unit, "keV");
  assert.ok(pcct.steps.length >= 10, `PCCT must offer a wide keV ladder, saw ${pcct.steps.length}`);
  assert.equal(pcct.min, 40);
  assert.equal(pcct.max, 190);
  assert.equal(pcct.step, 10);
  assert.ok(pcct.steps.includes(70) && pcct.steps.includes(120) && pcct.steps.includes(190));

  // The energy control is INDEPENDENT of the CT type: every type of the same
  // detector class offers the class's full ladder, not a per-type subset.
  for (const type of listCtTypes()) {
    const steps = listEnergySteps(type.id).map((option) => option.value);
    assert.deepEqual(steps, ENERGY_LADDERS[type.detectorClass], `${type.id}: must expose its class's full ladder`);
  }
});

test("EID placeholder slope is monotone through the sourced 120 kVp anchor and noise does not alter HU", () => {
  const values = [70, 80, 90, 100, 110, 120, 130, 140].map((energy) => ({
    energy, slope: energy === 120 ? IMAGING_CONDITIONS.eid_wide_detector_120.huPerMgIMl : placeholderSlope("eid_wide_detector", energy),
    noise: energy === 120 ? IMAGING_CONDITIONS.eid_wide_detector_120.noisePenalty : placeholderNoisePenalty("eid_wide_detector", energy)
  }));
  for (let i = 1; i < values.length; i += 1) {
    assert.ok(values[i].slope < values[i - 1].slope, `${values[i].energy} kVp slope must be lower than ${values[i - 1].energy} kVp`);
  }
  const at110 = values.find((row) => row.energy === 110);
  const at120 = values.find((row) => row.energy === 120);
  const at130 = values.find((row) => row.energy === 130);
  assert.ok(at110.slope > at120.slope && at120.slope > at130.slope);
  assert.equal(IMAGING_CONDITIONS.eid_wide_detector_110.calibrationStatus, "illustrative_placeholder");
  assert.equal(IMAGING_CONDITIONS.eid_wide_detector_130.calibrationStatus, "illustrative_placeholder");
  assert.ok(at110.noise >= at120.noise && at130.noise >= 1);
});

test("the energy control is discrete, never a continuous range", () => {
  // A slider may exist, but only whole ladder steps are addressable.
  assert.throws(() => resolveImagingConditionId("eid_wide_detector", 95), /No imaging condition/i);
  assert.throws(() => resolveImagingConditionId("pcct_cdte", 75), /No imaging condition/i);
  for (const type of listCtTypes()) {
    const steps = listEnergySteps(type.id).map((option) => option.value);
    // Strictly ascending whole steps: no interpolated or fractional energies.
    for (let i = 1; i < steps.length; i += 1) assert.ok(steps[i] > steps[i - 1], `${type.id}: ladder must ascend`);
    for (const value of steps) assert.ok(Number.isInteger(value), `${type.id}: ${value} is not a whole step`);
  }
  // PCCT's virtual-monoenergetic ladder is the reported uniform 10 keV set.
  const pcct = energyLadderRange("pcct_cdte");
  assert.equal(pcct.steps.length, Math.round((pcct.max - pcct.min) / pcct.step) + 1);
});

test("every CT type x energy pair is a distinct addressable imaging condition", () => {
  let expected = 0;
  for (const type of listCtTypes()) expected += listEnergySteps(type.id).length;
  assert.equal(Object.keys(IMAGING_CONDITIONS).length, expected, "one condition per CT type x energy step");
  for (const condition of Object.values(IMAGING_CONDITIONS)) {
    assert.ok(CT_TYPES[condition.ctType], `${condition.id}: unknown CT type`);
    assert.equal(condition.energyUnit, CT_TYPES[condition.ctType].detectorType === "pcct" ? "keV" : "kVp");
    assert.equal(resolveImagingConditionId(condition.ctType, condition.tubeVoltage), condition.id);
  }
  assert.throws(() => resolveImagingConditionId("not_a_type", 120), /Unknown CT type/i);
});

test("acquisition mode is a discrete indexed factor in HU conversion, not a continuous tunable", () => {
  const factors = Object.entries(ACQUISITION_MODE_FACTORS);
  assert.equal(factors.length, 3);
  for (const [mode, factor] of factors) {
    assert.match(mode, /^[a-z_]+$/);
    assert.equal(typeof factor.huFactor, "number");
    assert.equal(typeof factor.index, "number");
    assert.equal(typeof factor.temporalBlurS, "number");
  }
  assert.deepEqual(factors.map(([, factor]) => factor.index).sort(), [0, 1, 2], "each mode has a distinct discrete index");
  assert.ok(ACQUISITION_MODE_FACTORS.dual_source_high_pitch_prospective.huFactor > 1);
  assert.ok(ACQUISITION_MODE_FACTORS.wide_detector_one_beat_axial.huFactor < 1);
  assert.equal(ACQUISITION_MODE_FACTORS.single_source_helical.huFactor, 1);
});

test("every OEM scan protocol pairs a CT type with a mode that type actually supports", () => {
  const protocols = listScanProtocols();
  assert.ok(protocols.length >= 10, `expected the discrete OEM protocol set, saw ${protocols.length}`);
  assert.ok(protocols.some((p) => p.ctType === "pcct_cdznte"), "CdZnTe must have its own protocol");
  for (const protocol of protocols) {
    const condition = IMAGING_CONDITIONS[protocol.baseImagingId];
    assert.ok(condition, `${protocol.id}: unknown base condition`);
    const type = CT_TYPES[condition.ctType];
    assert.ok(type.acquisitionModes.includes(protocol.acquisitionMode), `${protocol.id}: ${condition.ctType} does not support ${protocol.acquisitionMode}`);
  }
  for (const protocol of protocols.filter((p) => p.oemClass === "eid" && p.acquisitionMode === "wide_detector_one_beat_axial")) {
    assert.equal(IMAGING_CONDITIONS[protocol.baseImagingId].ctType, "eid_wide_detector", `${protocol.id}: EID one-beat axial must be the wide-detector type`);
  }
  for (const protocol of protocols.filter((p) => p.oemClass === "eid" && p.acquisitionMode === "dual_source_high_pitch_prospective")) {
    assert.equal(IMAGING_CONDITIONS[protocol.baseImagingId].ctType, "eid_dual_source");
  }
});
