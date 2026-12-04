import test from "node:test";
import assert from "node:assert/strict";

import "../shared/cfd-reference-node.mjs";
import { buildReferenceCase, compareCfdRuns, evaluateAifCoupling, loadReferenceRun, setReferenceArtifacts } from "../shared/cfd-reference.mjs";

test("P5 differential: with no artifacts installed the case falls back and is flagged, not passed off as CFD", () => {
  const real = loadReferenceRun();
  setReferenceArtifacts({}); // clear the committed artifacts for this check
  try {
    const fixture = buildReferenceCase();
    assert.equal(fixture.provenance.real, false);
    assert.equal(fixture.provenance.fallback, true, "the fixture path must be explicitly flagged");
  } finally {
    // Restore the committed artifacts for the remaining tests in this file.
    const csv = real.tec ? `time_s,cfd_outlet_mgiml\n${real.tec.map((p) => `${p.timeS},${p.cfdOutletMgIml}`).join("\n")}` : null;
    setReferenceArtifacts({ receipt: real.receipt, tecCsv: csv, receiptRun2: null, inletTable: real.inletTable });
  }
});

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
