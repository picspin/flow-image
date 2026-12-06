import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the corrected calibration registry. The
// earlier revision failed this suite: it had seven fixed records and no CdZnTe
// type, so there was no versioned record for every CT type x energy pair.
//
// Contract: one versioned record per (CT type x energy) condition, each with a
// version id, a source citation and a date; any combination without a curated
// source stays an explicit placeholder and is never filled silently.
import {
  CALIBRATION_RECORDS, CALIBRATION_REGISTRY_VERSION, CALIBRATION_STATUS_PLACEHOLDER,
  CALIBRATION_STATUS_SOURCED, PROVENANCE_CLASSES, calibrationSummary,
  getCalibrationRecord, listCalibrationRecords
} from "../shared/calibration-registry.mjs";
import { IMAGING_CONDITIONS, getImagingCondition, listCtTypes, listEnergySteps } from "../shared/imaging.mjs";

test("the calibration registry is versioned", () => {
  assert.match(CALIBRATION_REGISTRY_VERSION, /^cal-registry-v\d+$/);
});

test("every CT type x energy pair has exactly one versioned calibration record", () => {
  const records = listCalibrationRecords();
  let expected = 0;
  for (const type of listCtTypes()) expected += listEnergySteps(type.id).length;
  assert.equal(records.length, expected, `expected one record per condition, saw ${records.length} of ${expected}`);
  assert.equal(new Set(records.map((r) => r.conditionId)).size, records.length, "condition ids must be unique");
  assert.equal(new Set(records.map((r) => r.calibrationId)).size, records.length, "calibration ids must be unique");
});

test("every calibration record carries a version id, a source citation and a date", () => {
  for (const record of listCalibrationRecords()) {
    assert.match(record.calibrationId, /^cal-[a-z0-9._-]+$/, `${record.calibrationId}: bad id`);
    assert.match(record.version, /^\d{4}\.\d+$/, `${record.calibrationId}: bad version`);
    assert.match(record.date, /^\d{4}-\d{2}-\d{2}$/, `${record.calibrationId}: bad date`);
    assert.ok(PROVENANCE_CLASSES.includes(record.provenanceClass), `${record.calibrationId}: bad provenance`);
    assert.equal(typeof record.source.citation, "string");
    assert.ok(record.source.citation.length > 20, `${record.calibrationId}: citation too short`);
    assert.ok(record.source.url, `${record.calibrationId}: missing source url`);
    assert.ok(record.noisePenalty > 0 || record.cnrReferenceMin > 0, `${record.calibrationId}: no noise/CNR guard`);
    assert.ok(record.huPerMgIMl > 0, `${record.calibrationId}: slope must be positive`);
  }
});

test("the design-doc-named detector classes are sourced, with real literature identifiers", () => {
  const eid = getCalibrationRecord("cal-eid-wide-detector-120-2026.2");
  const pcct = getCalibrationRecord("cal-pcct-cdte-70-2026.2");
  for (const record of [eid, pcct]) {
    assert.equal(record.status, CALIBRATION_STATUS_SOURCED, `${record.calibrationId} must be sourced`);
    assert.notEqual(record.provenanceClass, "illustrative_placeholder");
    assert.match(record.source.doi, /^10\.\d{4,9}\//, `${record.calibrationId}: needs a DOI`);
    assert.match(record.source.pmid, /^\d{6,9}$/, `${record.calibrationId}: needs a PMID`);
    assert.ok(record.uncertaintyHuPerMgIMl > 0, `${record.calibrationId}: a sourced estimate must state its uncertainty`);
  }
});

test("40 keV CdTe noise penalty is pinned to the BJR PCD-CT literature anchor", () => {
  const record = getCalibrationRecord("cal-pcct-cdte-40-2026.2");
  assert.equal(record.status, CALIBRATION_STATUS_SOURCED);
  assert.equal(record.provenanceClass, "literature_estimate");
  assert.equal(record.noisePenalty, 1.69, "the 40 keV PCD-CT anchor is the reported 69% phantom noise increase");
  assert.equal(record.source.pmid, "36633005");
  assert.match(record.source.reportedNoiseComparison, /69%/);
  assert.match(record.source.reportedQir4Outcome, /46\.1.*1\.8/);
  assert.match(record.source.reportedQir4Outcome, /1098.*14/);
  assert.match(record.source.supportingFourierAssessment, /39658761/);
  assert.match(record.source.supportingFourierAssessment, /25\.7.*39\.9/);
  assert.match(record.source.supportingFourierAssessment, /38560586 is unrelated/);
  assert.match(record.note, /not extrapolated|not a universal/i);
});

test("red line: an energy without a sourced value stays an explicit placeholder", () => {
  const placeholders = listCalibrationRecords().filter((record) => record.status === CALIBRATION_STATUS_PLACEHOLDER);
  assert.ok(placeholders.length > 0, "un-sourced conditions must still be present and labeled");
  for (const record of placeholders) {
    assert.equal(record.provenanceClass, "illustrative_placeholder");
    assert.match(record.source.citation, /placeholder|illustrative/i, `${record.calibrationId}: placeholder must say so`);
    assert.equal(record.source.doi ?? null, null, `${record.calibrationId}: a placeholder must not cite a DOI`);
    assert.equal(record.uncertaintyHuPerMgIMl, null, `${record.calibrationId}: a placeholder states no uncertainty`);
  }
  // Specifically: CdZnTe has no curated source yet and must not be silently filled.
  const cdznte = listCalibrationRecords().filter((record) => record.conditionId.startsWith("pcct_cdznte_"));
  assert.ok(cdznte.length > 0, "CdZnTe conditions must exist");
  for (const record of cdznte) {
    assert.equal(record.status, CALIBRATION_STATUS_PLACEHOLDER, `${record.calibrationId}: CdZnTe is not yet sourced`);
  }
  const summary = calibrationSummary();
  assert.equal(summary.sourced + summary.placeholder, summary.total);
  assert.equal(summary.status, "partially_sourced");
  assert.ok(summary.sourced >= 5 && summary.placeholder >= 1);
});

test("every imaging condition resolves to exactly one calibration record", () => {
  for (const condition of Object.values(IMAGING_CONDITIONS)) {
    const record = getCalibrationRecord(condition.calibrationId);
    assert.equal(record.calibrationId, condition.calibrationId);
    assert.equal(condition.huPerMgIMl, record.huPerMgIMl, `${condition.id}: slope must come from the record`);
    assert.equal(condition.calibrationStatus, record.status, `${condition.id}: status must come from the record`);
    assert.equal(condition.calibrationVersion, record.version);
    assert.equal(condition.calibrationDate, record.date);
  }
});

test("no condition claims to be validated, and the sourced ones are labeled as literature estimates", () => {
  const sourced = Object.values(IMAGING_CONDITIONS).filter((c) => c.calibrationStatus === CALIBRATION_STATUS_SOURCED);
  assert.ok(sourced.length >= 5, "at least the five curated conditions are sourced");
  for (const condition of sourced) {
    assert.notEqual(condition.provenanceClass, "phantom_measured", `${condition.id}: we did not run a phantom`);
    assert.equal(condition.validated, false, `${condition.id}: a literature estimate is not a validated value`);
  }
  for (const condition of Object.values(IMAGING_CONDITIONS)) {
    assert.equal(condition.validated, false, `${condition.id} must never be presented as validated`);
    assert.ok(condition.calibrationRecord, `${condition.id}: must expose its full calibration record`);
  }
});

test("the registry is frozen and deterministically enumerable", () => {
  assert.ok(Object.isFrozen(CALIBRATION_RECORDS));
  const first = listCalibrationRecords().map((r) => r.calibrationId);
  const second = listCalibrationRecords().map((r) => r.calibrationId);
  assert.deepEqual(first, second);
  assert.throws(() => getCalibrationRecord("cal-does-not-exist"), /Unknown calibration record/);
});

test("the registry depends on detector material, not a unified spectral standard", () => {
  // The design doc's principle: HU depends on detector material. At the SAME
  // energy, different materials must be separately addressable records.
  const byEnergy = new Map();
  for (const record of listCalibrationRecords()) {
    const condition = getImagingCondition(record.conditionId);
    if (!byEnergy.has(condition.tubeVoltage)) byEnergy.set(condition.tubeVoltage, []);
    byEnergy.get(condition.tubeVoltage).push(condition);
  }
  const at70 = byEnergy.get(70).map((c) => c.detectorMaterial);
  assert.ok(at70.includes("CdTe") && at70.includes("CdZnTe") && at70.includes("deep_silicon"), "70 keV must be addressable per material");
  const conditions = byEnergy.get(70).filter((c) => c.energyUnit === "keV");
  assert.equal(new Set(conditions.map((c) => c.calibrationId)).size, conditions.length, "each material keeps its own record");
});
