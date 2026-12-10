import assert from "node:assert/strict";
import { CATHETERS, CONTRAST_AGENTS, createDefaultInput, optimizeProtocol, simulate } from "../shared/zero-d.mjs";
import { BIFURCATION_CALIBRATIONS } from "../shared/transfer-kernels.mjs";
import { FOUR_D_FLOW_ANCHORS, fourDFlowCoInput } from "../shared/four-d-flow-anchors.mjs";
import { CROSS_VENDOR_DEMO_CONDITION_IDS, IMAGING_CONDITIONS, resolveImagingConditionId } from "../shared/imaging.mjs";
import { ENERGY_LADDERS } from "../shared/spectrum.mjs";
import { rankImagingConditions } from "../shared/image-quality.mjs";
import { CELL_PROVENANCE, catalogConflicts, catalogEntries } from "../shared/contrast-catalog.mjs";
import { citationMarker, referenceList } from "../shared/citations.mjs";
import { scenarioValidation, validationPanelsFor } from "../shared/scenario-validation.mjs";
import { HOME_METRIC_IDS, homeMetrics } from "../shared/home-metrics.mjs";
import { localMixingToHu } from "../shared/local-mixing.mjs";
import { buildCrossVendorDemo, fixedDemoInput, generateCaseLibrary, validateCaseRecord } from "../shared/cross-vendor-demo.mjs";
import { buildP2Report } from "../shared/p2-pipeline.mjs";
import { buildP3Report } from "../shared/p3-pipeline.mjs";
import "../shared/cfd-reference-node.mjs";
import { compareCfdRuns, evaluateAifCoupling, evaluateSolverConvergence, loadReproducibilityComparison, runReferenceCase } from "../shared/cfd-reference.mjs";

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

// --- P6 0D-only head-neck path plus the split liver path -----------------------------
{
  const headNeck = simulate({ ...base, scenario: "head_neck_cta", evaluationId: "head_neck_cta" });
  assert.equal(headNeck.metadata.model, "four_compartment_0d", "P6: head-neck stays in the 0D path");
  assert.equal(headNeck.metadata.bifurcationCalibration.status, "calibrated_openfoam", "P6: carotid calibration receipt promoted");
  assert.ok(headNeck.metrics.contrastPressure.totalPsi <= 300.0001, "P6: head-neck pressure hard gate");
  // Liver Part 1: the injection protocol is enabled and runs on the hard gate.
  const liver = simulate({ ...base, scenario: "abdominal_liver_cta", evaluationId: "abdominal_liver_cta" });
  assert.equal(liver.metadata.model, "four_compartment_0d", "P6: liver injection protocol stays in the 0D path");
  assert.ok(liver.metrics.contrastPressure.totalPsi <= 300.0001, "P6: liver pressure hard gate");
  assert.equal(liver.metadata.liverDualInput.provenanceClass, "literature_estimate", "P6: liver parenchyma stays a literature estimate");
  assert.equal(liver.metadata.liverDualInput.gates.passed, true, "P6: liver dual-input acceptance gates");
  for (const calibration of Object.values(BIFURCATION_CALIBRATIONS)) {
    assert.equal(calibration.status, "calibrated_openfoam", `P6: ${calibration.id} receipt status`);
    assert.equal(calibration.caseCount, 3, `P6: ${calibration.id} receipt count`);
  }
  assert.ok(FOUR_D_FLOW_ANCHORS.length >= 3, "P6: published 4D-flow provenance anchors");
  assert.ok(fourDFlowCoInput("berhane_2020_healthy_thoracic").coLMin > 0, "P6: selectable 4D-flow CO anchor");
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
  assert.equal(demo.metadata.calibrationStatus, "partially_sourced");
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

// --- P2 end-to-end: STL cleaning + variable property + pulsatile + nozzle, CCTA & CTPA --
for (const scenario of ["ccta", "ctpa"]) {
  const report = buildP2Report({ geometry: "aneurysm", input: { ...fixedDemoInput(), scenario, evaluationId: scenario } });
  assert.equal(report.metadata.calibrationStatus, "partially_sourced", `${scenario}: calibration registry must report the sourced/placeholder split`);
  assert.equal(report.cleaning.receipt.negativeVolumeCount, 0, `${scenario}: contract C hard gate`);
  assert.ok(report.regression.successRate >= 0.9, `${scenario}: cleaning success rate below gate`);
  assert.equal(report.regression.negativeVolumeTotal, 0, `${scenario}: negative volume must be zero`);
  assert.ok(report.variableProperty.variablePeakMgMl < report.variableProperty.passivePeakMgMl, `${scenario}: variable property must attenuate`);
  assert.equal(report.stratification.richLayerBelow, true, `${scenario}: stratification must settle contrast below`);
  assert.ok(report.pulsatile.pulsatile.instantaneousPeakHu > report.pulsatile.steady.instantaneousPeakHu, `${scenario}: pulsatile peak must exceed steady`);
  assert.ok(report.pulsatile.wss.timeAveragedPa > 0, `${scenario}: WSS must be reported`);
  assert.ok(report.nozzle.pressureDropPsi > 0, `${scenario}: nozzle anchor pressure drop missing`);
}
const p2a = buildP2Report({ geometry: "stenosis_75" });
const p2b = buildP2Report({ geometry: "stenosis_75" });
assert.equal(JSON.stringify(p2a), JSON.stringify(p2b), "P2 report must be deterministic");

// --- P3 end-to-end: surrogate gate + inverse optimization + calibration + 3D field surrogate --
const p3 = buildP3Report();
assert.equal(p3.metadata.calibrationStatus, "partially_sourced", "P3: calibration registry must report the sourced/placeholder split");
// Surrogate gate: TEC peak error <= 10%, inference < 100 ms.
assert.ok(p3.surrogate.heldOut.maxPeakRelErr <= 0.10, `P3: surrogate peak error ${(p3.surrogate.heldOut.maxPeakRelErr * 100).toFixed(1)}% exceeds gate`);
assert.ok(p3.surrogate.inferenceMs < 100, `P3: inference ${p3.surrogate.inferenceMs} ms exceeds gate`);
// Inverse optimization: standard case set within 20 rounds, quantifiable iodine saving.
assert.ok(p3.inverse.standardCaseSet.hitRate >= 0.8, `P3: inverse hit rate ${p3.inverse.standardCaseSet.hitRate} below gate`);
assert.ok(p3.inverse.standardCaseSet.maxRoundsUsed <= 20, `P3: inverse used ${p3.inverse.standardCaseSet.maxRoundsUsed} rounds`);
assert.ok(p3.inverse.standardCaseSet.iodineSavingFraction > 0, "P3: iodine saving must be quantifiable");
assert.ok(p3.inverse.solutions.some((s) => s.feasible && s.prediction.ci), "P3: a feasible solution must carry a CI");
assert.ok(p3.inverse.solutions.some((s) => !s.feasible && s.reason), "P3: an infeasible target must carry a reason");
// Test-bolus calibration: calibrated prediction beats the uncalibrated baseline.
assert.ok(p3.calibration.fit.ok, "P3: test-bolus fit must succeed");
assert.ok(p3.calibration.prediction.calibrated.peakTimeErrS <= p3.calibration.prediction.uncalibrated.peakTimeErrS, "P3: calibration must not worsen peak-time error");
// 3D field surrogate: FNO + residual U-Net across the four ideal families.
assert.equal(p3.fieldSurrogate.families.length, 4, "P3: four geometry families");
assert.equal(p3.fieldSurrogate.metadata.route, "FNO_plus_residual_unet");
for (const family of p3.fieldSurrogate.families) assert.ok(family.hybridMaxErr <= family.fnoMaxErr + 1e-9, `P3/${family.family}: residual U-Net must not worsen the field`);
// Discrete OEM acquisition protocols: acquisition mode is a discrete factor that shifts HU.
assert.ok(p3.acquisition.protocols.length >= 8, "P3: discrete OEM protocol set missing");
assert.ok(p3.acquisition.protocols.every((p) => ["pcct", "eid"].includes(p.oemClass)), "P3: protocols must be PCCT or EID-CT");
assert.ok(p3.acquisition.protocols.some((p) => p.acquisitionMode === "dual_source_high_pitch_prospective"), "P3: dual-source prospective mode missing");
assert.ok(p3.acquisition.protocols.some((p) => p.acquisitionMode === "wide_detector_one_beat_axial"), "P3: wide-detector one-beat mode missing");
assert.ok(p3.acquisition.modeContrast.peakHuRatio > 1, "P3: R-R acquisition mode must change peak HU");

const p3a = buildP3Report();
const p3b = buildP3Report();
assert.equal(JSON.stringify(p3a), JSON.stringify(p3b), "P3 report must be deterministic");

// --- P5 second compute layer: containerized straight-tube CFD reference case -------
const cfdA = runReferenceCase();
const cfdB = runReferenceCase();
assert.equal(cfdA.mesh.gate.pass, true, "P5: contract C mesh gate");
assert.equal(cfdA.mesh.receipt.negativeVolumeCount, 0, "P5: negative volume hard gate");
assert.equal(evaluateSolverConvergence(cfdA.solver).pass, true, "P5: solver must converge");
assert.equal(evaluateAifCoupling(cfdA.coupling).pass, true, "P5: CFD/0D coupling must stay aligned");
assert.equal(compareCfdRuns(cfdA, cfdB).pass, true, "P5: two runs must reproduce the peak HU within 1%");
assert.equal(cfdA.regression.p1PcctCdte70PeakHu, 573.4045, "P5: P1 baseline must stay frozen");
assert.equal(cfdA.regression.p1Eid80PeakHu, 701.6541, "P5: P2 baseline must stay frozen");
// The committed real container run is the source of truth when present.
assert.equal(cfdA.provenance.real, true, "P5: the committed real CFD receipt must be present");
const repro = loadReproducibilityComparison(cfdA);
assert.ok(repro?.real, "P5: the committed second real run must be present for the reproducibility gate");
assert.ok(repro.pass, `P5: two committed runs must agree within 1% (saw ${(repro.peakHuRelativeDifference * 100).toFixed(3)}%)`);

// --- P7: catalog provenance, 10 kVp ladder, scenario scoping, safety, metrics ------
{
  // Catalog: the operator table is checked against the EU SmPC main values and
  // the conflicts are registered, never silently resolved.
  const entries = catalogEntries();
  assert.equal(entries.length, Object.keys(CONTRAST_AGENTS).length, "P7: the catalog summary must cover every agent");
  assert.ok(entries.some((entry) => entry.agentId === "visipaque_270"), "P7: Iodixanol 270 must be added");
  assert.ok(entries.some((entry) => entry.agentId === "visipaque_270" && entry.newlyAdded === true), "P7: the added concentrations must be exposed as added");
  for (const entry of entries) {
    assert.equal(entry.runnable, entry.density20 != null && entry.density37 != null, `P7: ${entry.agentId} selectable flag`);
    for (const [cell, label] of Object.entries(entry.provenance)) assert.ok(Object.values(CELL_PROVENANCE).includes(label), `P7: ${entry.agentId}.${cell} provenance`);
  }
  assert.ok(catalogConflicts().length >= 4, "P7: the known operator-table conflicts must be registered");
  assert.equal(CONTRAST_AGENTS.ultravist_300.osmolalityMosmKg, 590, "P7: the EU main value must not be overwritten");

  // Ladder: the EID ladder is 10 kVp steps and every step is addressable.
  assert.deepEqual([...ENERGY_LADDERS.eid], [70, 80, 90, 100, 110, 120, 130, 140], "P7: the EID ladder must be 10 kVp steps");
  for (const energy of ENERGY_LADDERS.eid) assert.equal(resolveImagingConditionId("eid_wide_detector", energy), `eid_wide_detector_${energy}`);
  assert.equal(rankImagingConditions({ peakRoiMgMl: 3.5, evaluationId: "ccta", weightKg: 70 }).length, Object.keys(IMAGING_CONDITIONS).length, "P7: every condition must be scored");

  // Scenario scoping: liver content only under liver CTA, non-liver validation never under it.
  assert.deepEqual(validationPanelsFor("ccta"), ["p5", "p6-bifurcation", "p6-stenosis"], "P7: CCTA scope");
  assert.deepEqual(validationPanelsFor("abdominal_liver_cta"), ["p5", "p6-liver"], "P7: liver scope");
  assert.equal(scenarioValidation("ctpa").liverDualInput, false, "P7: CTPA must not show the liver panel");

  // Citations: the three liver anchors resolve to numbered markers.
  assert.equal(referenceList().length, 3, "P7: three liver references");
  assert.equal(citationMarker("keiding2012").index, 1);

  // Safety + home metrics: ten metrics, the safety indicator advisory, never a diagnosis.
  const p7Result = simulate({ ...base, scenario: "ccta", evaluationId: "ccta" });
  assert.equal(p7Result.metrics.injectionSafety.advisory, true, "P7: safety stays advisory");
  assert.equal(p7Result.metrics.injectionSafety.isDiagnosis, false, "P7: safety is not a diagnosis");
  assert.equal(p7Result.metrics.injectionSafety.riskLevel, "low", "P7: the default protocol is low risk");
  const safetyResult = simulate({ ...base, scenario: "ccta", evaluationId: "ccta", catheter: CATHETERS["22G"], rateMlS: 6 });
  assert.equal(safetyResult.metrics.injectionSafety.riskLevel, "high", "P7: a 22G at 6 mL/s must be high risk");
  assert.ok(safetyResult.metrics.injectionSafety.flags.some((flag) => flag.id === "rate_exceeds_gauge_rating"));
  const metrics = homeMetrics({ result: p7Result, imageQuality: null });
  assert.equal(metrics.length, 10, "P7: the home sidebar carries ten metrics");
  assert.equal(metrics.map((metric) => metric.id).join(","), HOME_METRIC_IDS.join(","), "P7: the sidebar order matches the registry");
  // The optimizer must never prefer a high-risk candidate when a safe one exists.
  const p7Proposal = optimizeProtocol({ ...base, scenario: "ccta", evaluationId: "ccta" }, { targetHu: 350, minimumPlatformS: 4 });
  assert.notEqual(p7Proposal.result.metrics.injectionSafety.riskLevel, "high", "P7: the inverse proposal must not be high risk");
  // Re-pinned P1/P2 baselines survive the ladder and catalog expansion.
  assert.equal(cfdA.regression.p1PcctCdte70PeakHu, 573.4045, "P7: P1 baseline must stay frozen");
  assert.equal(cfdA.regression.p1Eid80PeakHu, 701.6541, "P7: P2 baseline must stay frozen");
}

console.log(`E2E smoke PASS: 0D (CCTA+CTPA) + P1 chain (local mixing + 4-condition HU) + cross-vendor demo + case library (${library.length} records) + P2 (STL cleaning ${p2a.regression.successes}/${p2a.regression.caseCount}, variable property, pulsatile, nozzle anchor) + P3 (surrogate peak err ${(p3.surrogate.heldOut.maxPeakRelErr * 100).toFixed(1)}%, inference ${p3.surrogate.inferenceMs.toFixed(3)} ms, inverse hit ${(p3.inverse.standardCaseSet.hitRate * 100).toFixed(0)}% in <=${p3.inverse.standardCaseSet.maxRoundsUsed} rounds, calibration, FNO+U-Net field surrogate, ${p3.acquisition.protocols.length} discrete OEM protocols) + P5 (straight-tube CFD receipt, mesh gate ${cfdA.mesh.receipt.negativeVolumeCount} negative volume, solver converged, coupling ${cfdA.coupling.peakTimeErrorS.toFixed(2)} s, reproducible peak within 1%) + P7 (catalog provenance + 10 kVp ladder + scenario-scoped validation + advisory injection safety + 10 home metrics).`);
