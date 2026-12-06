import test from "node:test";
import assert from "node:assert/strict";

// P6 red-first sentinels. 0D remains the protocol/TDC main line; P1 kernels
// are field-validation/display only and 3D is never admitted to inverse search.
import { PRESSURE_LIMIT_PSI, createDefaultInput, optimizeProtocol, simulate } from "../shared/zero-d.mjs";
import { getEvaluationCondition } from "../shared/imaging.mjs";
import { BIFURCATION_CALIBRATIONS, TARGET_KERNELS, bifurcationCalibrationStatus } from "../shared/transfer-kernels.mjs";
import { STENOSIS_KERNELS } from "../shared/transfer-kernels.mjs";
import { assessStenosisRoi } from "../shared/stenosis-assessment.mjs";

function aif(result) { return result.points.map((point) => ({ tS: point.tS, mgIml: point.aorticMgMl })); }

test("P6 names all three bifurcation classes with promoted 3D-calibration receipts", () => {
  for (const id of ["carotid_head_neck", "aortoiliac_abdominal", "coronary_ccta"]) {
    const receipt = BIFURCATION_CALIBRATIONS[id];
    assert.ok(receipt, `${id} must be registered`);
    assert.equal(receipt.status, "calibrated_openfoam");
    assert.equal(receipt.caseCount, 3, "each class needs its full three-case receipt");
    assert.equal(receipt.casePlan.length, 3, "each class must specify its 2–3 planned cases");
    assert.ok(receipt.splitRatio > 0 && receipt.splitRatio < 1);
    assert.ok(receipt.extraDispersionS > 0 && receipt.delayS >= 0 && receipt.attenuation > 0 && receipt.attenuation <= 1);
  }
  assert.equal(bifurcationCalibrationStatus(TARGET_KERNELS.head_neck_cta).status, "calibrated_openfoam");
});

test("P6 head-neck CTA uses the supplied HU and trigger anchors and stays in the 0D inverse loop", () => {
  const evaluation = getEvaluationCondition("head_neck_cta");
  assert.deepEqual([evaluation.minHu, evaluation.maxHu], [300, 420]);
  assert.deepEqual(evaluation.triggerRangeHu, [90, 150]);
  assert.equal(evaluation.preferredTriggerHu, 120);
  const input = { ...createDefaultInput(), scenario: "head_neck_cta", evaluationId: "head_neck_cta" };
  const result = simulate(input);
  assert.equal(result.metadata.model, "four_compartment_0d");
  assert.equal(result.metadata.evaluation.id, "head_neck_cta");
  assert.equal(result.metadata.targetKernel.id, "head_neck_cta");
  const proposal = optimizeProtocol(input, { targetHu: evaluation.targetHu, minimumPlatformS: 4 });
  assert.ok(proposal.pressureOk);
  assert.ok(proposal.result.metrics.contrastPressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5);
  assert.ok(proposal.result.metrics.peakHu >= evaluation.minHu, "inverse result must achieve the diagnosable lower HU anchor");
});

test("P6 abdominal liver CTA is split: injection protocol enabled, parenchyma prediction gated as a literature estimate", () => {
  const input = { ...createDefaultInput(), scenario: "abdominal_liver_cta", evaluationId: "abdominal_liver_cta" };
  const kernel = TARGET_KERNELS.abdominal_liver_cta;
  assert.equal(kernel.status, "literature_estimate");
  assert.equal(kernel.provenanceClass, "literature_estimate");
  assert.equal(kernel.locallyValidated, false);
  assert.ok(kernel.dualInput, "the minimal dual-input form must be present");
  const result = simulate(input);
  assert.equal(result.metadata.model, "four_compartment_0d");
  assert.ok(result.metrics.contrastPressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5, "liver injection protocol stays on the hard pressure gate");
  assert.equal(result.metadata.liverDualInput.gates.passed, true);
  assert.equal(result.metadata.liverDualInput.locallyValidated, false);
  const proposal = optimizeProtocol(input, { targetHu: getEvaluationCondition("abdominal_liver_cta").targetHu, minimumPlatformS: 4 });
  assert.ok(proposal?.pressureOk, "liver inverse search must be reachable and pressure-feasible");
});

test("P6 stenosis grades monotonically attenuate and delay the downstream ROI", () => {
  const result = simulate();
  const curve = aif(result);
  const targetHu = 350;
  const args = { aif: curve, targetHu, huPerMgIMl: result.metadata.imaging.huPerMgIMl };
  const mild = assessStenosisRoi({ ...args, gradeId: "stenosis_30_49" });
  const moderate = assessStenosisRoi({ ...args, gradeId: "stenosis_50_69" });
  const severe = assessStenosisRoi({ ...args, gradeId: "stenosis_70_99" });
  assert.ok(mild.peakHu > moderate.peakHu && moderate.peakHu > severe.peakHu);
  assert.ok(mild.peakDelayS < moderate.peakDelayS && moderate.peakDelayS < severe.peakDelayS);
  assert.ok(mild.dispersionFwhmBroadeningS < moderate.dispersionFwhmBroadeningS && moderate.dispersionFwhmBroadeningS < severe.dispersionFwhmBroadeningS);
  assert.equal(mild.downstreamSpatialFilling.pseudoFillingDefectRisk, "low");
  assert.equal(severe.downstreamSpatialFilling.pseudoFillingDefectRisk, "high");
  assert.match(severe.downstreamSpatialFilling.ctFfrInterpretation, /does not calculate CT-FFR/i);
  assert.equal(Object.keys(STENOSIS_KERNELS).length, 3);
});

test("P6 safety invariant: the runnable new-scenario inverse proposal honors the pressure cutoff", () => {
  const scenario = "head_neck_cta";
  const input = { ...createDefaultInput(), scenario, evaluationId: scenario };
  const proposal = optimizeProtocol(input, { targetHu: getEvaluationCondition(scenario).targetHu, minimumPlatformS: 4 });
  assert.ok(proposal.pressureOk, `${scenario}: inverse proposal must be pressure-feasible`);
  assert.ok(proposal.result.metrics.contrastPressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5, `${scenario}: pressure cutoff breached`);
});
