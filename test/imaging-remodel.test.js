import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the Part 3 imaging-condition remodel.
// CT type is the upper-level category; tube voltage is a separate discrete
// option under it. EID-CT is split into wide-detector and dual-source, never
// merged. Acquisition mode stays a discrete factor, never a continuous tunable.
import {
  ACQUISITION_MODE_FACTORS, CT_TYPES, IMAGING_CONDITIONS,
  listCtTypes, listSpectrumOptions, resolveImagingConditionId
} from "../shared/imaging.mjs";
import { listScanProtocols } from "../shared/acquisition-protocol.mjs";

test("CT type is the upper-level category and tube voltage is a separate option under it", () => {
  const types = listCtTypes();
  assert.ok(types.length >= 4, `expected at least four CT types, saw ${types.length}`);
  for (const type of types) {
    assert.equal(typeof type.id, "string");
    assert.equal(typeof type.label, "string");
    const options = listSpectrumOptions(type.id);
    assert.ok(options.length >= 1, `${type.id}: a CT type must offer at least one tube voltage / energy option`);
    for (const option of options) {
      assert.equal(option.ctType, type.id);
      assert.equal(typeof option.value, "number");
      assert.equal(typeof option.unit, "string");
      assert.equal(typeof option.label, "string");
    }
  }
  // Tube voltage is discrete: every option is a named value, and there is no
  // continuous slider range anywhere in the registry.
  for (const type of types) {
    assert.equal("voltageRange" in type, false, `${type.id}: tube voltage must not be a continuous range`);
    assert.equal("slider" in type, false);
  }
});

test("EID-CT is split into wide-detector and dual-source as separate types, never merged", () => {
  const ids = listCtTypes().map((type) => type.id);
  assert.ok(ids.includes("eid_wide_detector"), "wide-detector EID is its own CT type");
  assert.ok(ids.includes("eid_dual_source"), "dual-source EID is its own CT type");
  const wide = CT_TYPES.eid_wide_detector;
  const dual = CT_TYPES.eid_dual_source;
  assert.notEqual(wide.id, dual.id);
  assert.notEqual(wide.detectorClass, dual.detectorClass);
  assert.deepEqual([...wide.acquisitionModes].sort(), ["single_source_helical", "wide_detector_one_beat_axial"]);
  assert.deepEqual([...dual.acquisitionModes], ["dual_source_high_pitch_prospective"]);
  // A merged "eid_120" condition must not exist any more.
  assert.equal(IMAGING_CONDITIONS.eid_120, undefined, "the merged EID condition must be gone");
  assert.equal(IMAGING_CONDITIONS.eid_80, undefined);
});

test("every imaging condition is addressable as CT type + tube voltage", () => {
  for (const condition of Object.values(IMAGING_CONDITIONS)) {
    assert.ok(CT_TYPES[condition.ctType], `${condition.id}: unknown CT type ${condition.ctType}`);
    const options = listSpectrumOptions(condition.ctType);
    assert.ok(options.some((option) => option.value === condition.tubeVoltage), `${condition.id}: voltage not offered by its type`);
    assert.equal(resolveImagingConditionId(condition.ctType, condition.tubeVoltage), condition.id);
  }
  assert.throws(() => resolveImagingConditionId("eid_wide_detector", 999), /no imaging condition|Unknown/i);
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
  const indices = factors.map(([, factor]) => factor.index);
  assert.deepEqual([...indices].sort(), [0, 1, 2], "each mode has a distinct discrete index");
  // The factor is multiplicative on the base slope, and only whole modes exist.
  assert.ok(ACQUISITION_MODE_FACTORS.dual_source_high_pitch_prospective.huFactor > 1);
  assert.ok(ACQUISITION_MODE_FACTORS.wide_detector_one_beat_axial.huFactor < 1);
  assert.equal(ACQUISITION_MODE_FACTORS.single_source_helical.huFactor, 1);
});

test("every OEM scan protocol pairs a CT type with a mode that type actually supports", () => {
  const protocols = listScanProtocols();
  assert.ok(protocols.length >= 9, `expected the discrete OEM protocol set, saw ${protocols.length}`);
  for (const protocol of protocols) {
    const condition = IMAGING_CONDITIONS[protocol.baseImagingId];
    assert.ok(condition, `${protocol.id}: unknown base condition`);
    const type = CT_TYPES[condition.ctType];
    assert.ok(type.acquisitionModes.includes(protocol.acquisitionMode), `${protocol.id}: ${condition.ctType} does not support ${protocol.acquisitionMode}`);
  }
  const eidWide = protocols.filter((p) => p.oemClass === "eid" && p.acquisitionMode === "wide_detector_one_beat_axial");
  for (const protocol of eidWide) {
    assert.equal(IMAGING_CONDITIONS[protocol.baseImagingId].ctType, "eid_wide_detector", `${protocol.id}: EID one-beat axial must be the wide-detector type`);
  }
  const eidDual = protocols.filter((p) => p.oemClass === "eid" && p.acquisitionMode === "dual_source_high_pitch_prospective");
  for (const protocol of eidDual) assert.equal(IMAGING_CONDITIONS[protocol.baseImagingId].ctType, "eid_dual_source");
});
