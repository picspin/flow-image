import assert from "node:assert/strict";
import { createDefaultInput, optimizeProtocol, simulate } from "../shared/zero-d.mjs";
import { CROSS_VENDOR_DEMO_CONDITION_IDS } from "../shared/imaging.mjs";
import { localMixingToHu } from "../shared/local-mixing.mjs";
import { buildCrossVendorDemo, fixedDemoInput, generateCaseLibrary, validateCaseRecord } from "../shared/cross-vendor-demo.mjs";

// --- 0D-only smoke (P0 regression) -------------------------------------------------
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

// --- P1 end-to-end: 0D AIF -> local mixing -> virtual HU, for CCTA and CTPA ---------
for (const scenario of ["ccta", "ctpa"]) {
  const input = { ...fixedDemoInput(), scenario, evaluationId: scenario };
  const baseline = simulate(input);
  const aif = baseline.points.map((point) => ({ tS: point.tS, mgIml: point.roiMgMl }));
  const chain = localMixingToHu({ aif, geometry: "stenosis_75", conditionIds: CROSS_VENDOR_DEMO_CONDITION_IDS });
  assert.equal(chain.conditionCurves.length, 4, `${scenario}: expected four HU curves`);
  for (const curve of chain.conditionCurves) {
    assert.ok(curve.peakHu > 0, `${scenario}/${curve.imagingId}: expected positive HU`);
  }
  assert.ok(chain.mixing.metrics.roiPeakMgMl < chain.mixing.metrics.inletPeakMgMl, `${scenario}: local mixing must attenuate the ROI peak`);
  // Robust broadening invariant: dispersion always widens the curve, even when a
  // sharp falling edge (CTPA end-of-injection) pulls the apparent peak earlier.
  assert.ok(chain.mixing.metrics.fwhmBroadeningS > 0, `${scenario}: local mixing must broaden the ROI curve`);
  assert.equal(chain.metadata.surrogateSeam.implemented, false, `${scenario}: surrogate must stay unimplemented`);
}

// --- P1 core deliverable: cross-vendor four-curve demo -----------------------------
for (const geometry of [null, "stenosis_50"]) {
  const demo = buildCrossVendorDemo({ geometry });
  assert.equal(demo.comparison.length, 4, "cross-vendor demo must yield four curves");
  assert.equal(new Set(demo.table.map((row) => row.peakHu.toFixed(6))).size, 4, "each condition must peak differently");
  assert.equal(demo.metadata.calibrationStatus, "illustrative_placeholder");
  for (const row of demo.table) assert.ok(row.cnrProxyAtPeak > 0, `${row.imagingId}: CNR label missing`);
}

// --- P1 case library: schema-valid, deterministic, >= 50 records -------------------
const library = generateCaseLibrary({ targetCount: 54 });
assert.ok(library.length >= 50, `case library must hold >= 50 records, saw ${library.length}`);
for (const record of library) {
  const check = validateCaseRecord(record);
  assert.ok(check.valid, `invalid case record ${record.caseId}: ${check.errors.join(", ")}`);
}
const rerun = generateCaseLibrary({ targetCount: 54 });
assert.equal(JSON.stringify(library), JSON.stringify(rerun), "case library generation must be deterministic");

console.log(`E2E smoke PASS: 0D (CCTA+CTPA) + P1 chain (local mixing + 4-condition HU) + cross-vendor demo + case library (${library.length} records).`);
