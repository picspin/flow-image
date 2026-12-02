import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before shared/calibration-registry.mjs existed,
// so this suite initially failed with ERR_MODULE_NOT_FOUND. It pins the Part 1
// contract: versioned calibration records with a version id, a source citation
// and a date, and an explicit placeholder status for anything not yet sourced.
import {
  CALIBRATION_RECORDS, CALIBRATION_REGISTRY_VERSION, CALIBRATION_STATUS_PLACEHOLDER,
  CALIBRATION_STATUS_SOURCED, PROVENANCE_CLASSES, calibrationSummary,
  getCalibrationRecord, listCalibrationRecords
} from "../shared/calibration-registry.mjs";
import { IMAGING_CONDITIONS, getImagingCondition } from "../shared/imaging.mjs";

test("the calibration registry is versioned", () => {
  assert.match(CALIBRATION_REGISTRY_VERSION, /^cal-registry-v\d+$/);
});

test("every calibration record carries a version id, a source citation and a date", () => {
  const records = listCalibrationRecords();
  assert.ok(records.length >= 7, `expected the full condition set, saw ${records.length}`);
  for (const record of records) {
    assert.match(record.calibrationId, /^cal-[a-z0-9._-]+$/, `${record.calibrationId}: bad id`);
    assert.match(record.version, /^\d{4}\.\d+$/, `${record.calibrationId}: bad version`);
    assert.match(record.date, /^\d{4}-\d{2}-\d{2}$/, `${record.calibrationId}: bad date`);
    assert.ok(PROVENANCE_CLASSES.includes(record.provenanceClass), `${record.calibrationId}: bad provenance`);
    assert.equal(typeof record.source.citation, "string");
    assert.ok(record.source.citation.length > 20, `${record.calibrationId}: citation too short`);
    assert.ok(record.source.url, `${record.calibrationId}: missing source url`);
    // Design doc: every record must carry a noise penalty OR a reference CNR threshold.
    assert.ok(record.noisePenalty > 0 || record.cnrReferenceMin > 0, `${record.calibrationId}: no noise/CNR guard`);
  }
});

test("the two design-doc-named conditions are sourced, with real literature identifiers", () => {
  const eid = getCalibrationRecord("cal-eid-wd-120-2026.1");
  const pcct = getCalibrationRecord("cal-pcct-cdte-70-2026.1");
  for (const record of [eid, pcct]) {
    assert.equal(record.status, CALIBRATION_STATUS_SOURCED, `${record.calibrationId} must be sourced`);
    assert.notEqual(record.provenanceClass, "illustrative_placeholder");
    assert.match(record.source.doi, /^10\.\d{4,9}\//, `${record.calibrationId}: needs a DOI`);
    assert.match(record.source.pmid, /^\d{6,9}$/, `${record.calibrationId}: needs a PMID`);
    assert.ok(record.uncertaintyHuPerMgIMl > 0, `${record.calibrationId}: a sourced estimate must state its uncertainty`);
  }
});

test("red line: a condition without a sourced value stays an explicit placeholder, never silently filled", () => {
  const records = listCalibrationRecords();
  const placeholders = records.filter((record) => record.status === CALIBRATION_STATUS_PLACEHOLDER);
  assert.ok(placeholders.length > 0, "the un-sourced conditions must still be present and labeled");
  for (const record of placeholders) {
    assert.equal(record.provenanceClass, "illustrative_placeholder");
    assert.match(record.source.citation, /placeholder|illustrative/i, `${record.calibrationId}: placeholder must say so`);
    assert.equal(record.source.doi ?? null, null, `${record.calibrationId}: a placeholder must not cite a DOI`);
  }
  const summary = calibrationSummary();
  assert.equal(summary.sourced + summary.placeholder, summary.total);
  assert.equal(summary.status, "partially_sourced", "the registry is not fully sourced and must say so");
  assert.ok(summary.sourced >= 2 && summary.placeholder >= 1);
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
  assert.ok(sourced.length >= 2, "at least the two named conditions are sourced");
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
