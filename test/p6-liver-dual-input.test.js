import test from "node:test";
import assert from "node:assert/strict";

// P6 liver CTA split — red-first sentinels.
//
// Part 1: the injection protocol (rate/volume/saline/pressure drop/hard cutoff)
// is available for liver CTA on the same L1 Hagen-Poiseuille + hard-cutoff path
// as aorta and head-neck, and does NOT depend on the liver dual input.
//
// Part 2: the L4 liver-bed enhancement prediction is a minimal dual-input form
// (hepatic artery chain + portal vein chain + weighting, no 1D arterial tree).
// It is a sourced literature estimate, never presented as locally validated,
// and it is admitted only through explicit acceptance gates.
import { PRESSURE_LIMIT_PSI, createDefaultInput, optimizeProtocol, simulate } from "../shared/zero-d.mjs";
import { getEvaluationCondition } from "../shared/imaging.mjs";
import { TARGET_KERNELS } from "../shared/transfer-kernels.mjs";
import {
  LIVER_DUAL_INPUT_PARAMETERS,
  LIVER_DUAL_INPUT_RANGES,
  LIVER_DUAL_INPUT_VERSION,
  LIVER_LITERATURE_ANCHORS,
  LIVER_PROVENANCE_CLASS,
  evaluateLiverDualInputGates,
  liverPortalVeinAttenuation,
  liverPortalVeinDelayS,
  liverPortalVeinDispersionS
} from "../shared/liver-dual-input.mjs";

const LIVER_INPUT = { ...createDefaultInput(), scenario: "abdominal_liver_cta", evaluationId: "abdominal_liver_cta" };

function peakOf(points, key) {
  let index = 0;
  for (let i = 1; i < points.length; i += 1) if (points[i][key] > points[index][key]) index = i;
  return { index, tS: points[index].tS, value: points[index][key] };
}

// --- Part 1: the injection protocol is enabled and independent of the dual input -----

test("P6 liver CTA is no longer a whole-scenario block", () => {
  assert.notEqual(TARGET_KERNELS.abdominal_liver_cta.status, "blocked_missing_dual_input_plan");
  assert.equal(TARGET_KERNELS.abdominal_liver_cta.missingPlan, undefined);
  const result = simulate(LIVER_INPUT);
  assert.equal(result.metadata.model, "four_compartment_0d");
  assert.equal(result.metadata.evaluation.id, "abdominal_liver_cta");
  assert.equal(result.metadata.targetKernel.id, "abdominal_liver_cta");
});

test("P6 liver CTA injection protocol is available and reaches the diagnostic window", () => {
  const result = simulate(LIVER_INPUT);
  const evaluation = getEvaluationCondition("abdominal_liver_cta");
  assert.ok(result.metrics.peakHu > 0, "the liver ROI must enhance");
  // The TBW/Bae default is a reference input, not a prescribed diagnostic
  // injection. It may sit below the 300 HU display target; the shared optimizer
  // must still find a pressure-feasible protocol in the declared 250–400 band.
  assert.ok(result.metrics.totalIodineG > 0);
  const proposal = optimizeProtocol(LIVER_INPUT, { targetHu: evaluation.targetHu, minimumPlatformS: 4 });
  assert.equal(proposal.feasible, true, "the liver protocol search must reach the diagnostic window");
  assert.ok(proposal.result.metrics.peakHu >= evaluation.minHu && proposal.result.metrics.peakHu <= evaluation.maxHu);
  assert.ok(proposal.platformS >= 4);
});

test("P6 liver CTA injection protocol runs on L1 Hagen-Poiseuille with the hard cutoff", () => {
  const result = simulate(LIVER_INPUT);
  const pressure = result.metrics.contrastPressure;
  assert.ok(Number.isFinite(pressure.totalPsi) && pressure.totalPsi > 0, "liver must report an injection pressure");
  assert.ok(pressure.catheterPsi > 0, "liver must report the catheter-segment pressure drop");
  assert.ok(pressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5, "liver must honor the pressure hard cutoff");
  assert.equal(result.metrics.effectiveContrastRateMlS, result.phasePlan[0].effectiveFlowMlS);
  assert.ok(pressure.totalPsi >= pressure.catheterPsi, "the total must include the catheter segment drop");
  // The same phase plan contract as every other scenario: contrast then saline flush.
  assert.deepEqual(result.phasePlan.map((phase) => phase.kind), ["contrast", "saline"]);
});

test("P6 liver CTA injection protocol does not depend on the dual input", () => {
  // The injection phase plan is a function of the protocol and catheter only.
  // A scenario with no dual-input block and the identical protocol must produce
  // byte-identical injection numbers, which is what makes Part 1 independent.
  const liver = simulate(LIVER_INPUT);
  const noDual = simulate({ ...LIVER_INPUT, scenario: "ccta", evaluationId: "ccta" });
  assert.equal(noDual.metadata.dualInput, null);
  assert.equal(liver.metrics.contrastPressure.totalPsi, noDual.metrics.contrastPressure.totalPsi);
  assert.equal(liver.metrics.effectiveContrastRateMlS, noDual.metrics.effectiveContrastRateMlS);
  assert.equal(liver.metrics.totalInjectionS, noDual.metrics.totalInjectionS);
  assert.equal(liver.metrics.effectiveSalineRateMlS, noDual.metrics.effectiveSalineRateMlS);
  // And the liver ROI curve is the only thing the dual input changes.
  assert.notEqual(liver.metrics.peakHu, noDual.metrics.peakHu);
});

test("P6 liver CTA inverse search returns a pressure-feasible proposal", () => {
  const evaluation = getEvaluationCondition("abdominal_liver_cta");
  const proposal = optimizeProtocol(LIVER_INPUT, { targetHu: evaluation.targetHu, minimumPlatformS: 4 });
  assert.ok(proposal, "liver inverse search must return a candidate");
  assert.ok(proposal.pressureOk, "liver inverse search must respect the pressure hard gate");
  assert.ok(proposal.result.metrics.contrastPressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5);
});

// --- Part 2: minimal dual-input form -------------------------------------------------

test("P6 liver dual input is two chains plus weighting with no 1D arterial tree", () => {
  assert.equal(LIVER_DUAL_INPUT_VERSION, "p6-liver-dual-input-v1");
  const kernel = TARGET_KERNELS.abdominal_liver_cta;
  assert.ok(kernel.dualInput, "the liver target kernel must carry the dual-input block");
  assert.deepEqual(Object.keys(kernel.dualInput).sort(), [
    "arterialWeight", "portalAttenuation", "portalDelayS", "portalDispersionS", "portalWeight"
  ].sort());
  // The portal chain is the arterial chain composed with one merged equivalent
  // splanchnic/PV kernel: the plumbing adds delay and dispersion and multiplies
  // attenuation. No separate compartment or tree is introduced.
  assert.equal(kernel.dualInput.portalDelayS, LIVER_DUAL_INPUT_PARAMETERS.splanchnicTransitS);
  assert.equal(kernel.dualInput.portalDispersionS, LIVER_DUAL_INPUT_PARAMETERS.splanchnicExtraDispersionS);
  assert.equal(kernel.dualInput.portalAttenuation, LIVER_DUAL_INPUT_PARAMETERS.splanchnicAttenuation);
  assert.equal(kernel.dualInput.arterialWeight, LIVER_DUAL_INPUT_PARAMETERS.arterialWeight);
  assert.equal(kernel.dualInput.portalWeight, LIVER_DUAL_INPUT_PARAMETERS.portalWeight);
  const result = simulate(LIVER_INPUT);
  const point = result.points[10];
  assert.ok(Number.isFinite(point.arterialRoiMgMl), "the hepatic-artery chain must be exposed per time point");
  assert.ok(Number.isFinite(point.portalRoiMgMl), "the portal-vein chain must be exposed per time point");
});

test("P6 liver dual input: weights sum to one and the parameter ranges are honored", () => {
  const p = LIVER_DUAL_INPUT_PARAMETERS;
  assert.ok(Math.abs(p.arterialWeight + p.portalWeight - 1) <= 1e-12, "arterial + portal weight must sum to 1");
  const [aMin, aMax] = LIVER_DUAL_INPUT_RANGES.arterialWeight;
  assert.ok(p.arterialWeight >= aMin && p.arterialWeight <= aMax, "arterial weight out of the sourced range");
  const [pMin, pMax] = LIVER_DUAL_INPUT_RANGES.portalWeight;
  assert.ok(p.portalWeight >= pMin && p.portalWeight <= pMax, "portal weight out of the sourced range");
  const [dMin, dMax] = LIVER_DUAL_INPUT_RANGES.hepaticArterialDelayS;
  assert.ok(p.hepaticArterialDelayS >= dMin && p.hepaticArterialDelayS <= dMax, "hepatic arterial delay out of the sourced range");
  const [sMin, sMax] = LIVER_DUAL_INPUT_RANGES.splanchnicTransitS;
  assert.ok(p.splanchnicTransitS >= sMin && p.splanchnicTransitS <= sMax, "splanchnic transit out of the sourced range");
});

test("P6 liver dual input: delay ordering and portal dispersion are correct by construction", () => {
  const p = LIVER_DUAL_INPUT_PARAMETERS;
  assert.ok(p.hepaticArterialDelayS < liverPortalVeinDelayS(p), "d_HA must be shorter than d_PV");
  assert.ok(
    liverPortalVeinDispersionS(p) > p.hepaticArterialDispersionS * 1.5,
    "the portal chain must be clearly more dispersed than the arterial chain"
  );
  assert.ok(liverPortalVeinAttenuation(p) < p.hepaticArterialAttenuation, "the portal chain must attenuate at least as much");
});

test("P6 liver dual input: every parameter carries a sourced literature anchor", () => {
  assert.equal(LIVER_PROVENANCE_CLASS, "literature_estimate");
  assert.ok(LIVER_LITERATURE_ANCHORS.length >= 4, "the literature anchor set must be recorded");
  for (const anchor of LIVER_LITERATURE_ANCHORS) {
    assert.ok(anchor.id && anchor.claim && anchor.source, `anchor ${anchor.id} is missing provenance`);
    assert.equal(anchor.provenanceClass, "literature_estimate");
    assert.equal(anchor.locallyValidated, false, "no liver anchor may claim local validation");
  }
  const ids = LIVER_LITERATURE_ANCHORS.map((anchor) => anchor.id);
  for (const required of ["ha_pv_split", "portal_delay", "portal_dispersion", "parenchyma_magnitude"]) {
    assert.ok(ids.includes(required), `missing literature anchor ${required}`);
  }
});

test("P6 liver parenchyma prediction is labeled a literature estimate and gated", () => {
  const kernel = TARGET_KERNELS.abdominal_liver_cta;
  assert.equal(kernel.status, "literature_estimate");
  assert.equal(kernel.provenanceClass, "literature_estimate");
  assert.equal(kernel.locallyValidated, false);
  const result = simulate(LIVER_INPUT);
  const gates = result.metadata.liverDualInput.gates;
  assert.equal(gates.passed, true, `liver acceptance gates must pass: ${JSON.stringify(gates.gates)}`);
  assert.equal(result.metadata.liverDualInput.provenanceClass, "literature_estimate");
  assert.equal(result.metadata.liverDualInput.locallyValidated, false);
});

test("P6 liver acceptance gates: arterial-phase peak precedes the portal-phase peak", () => {
  const result = simulate(LIVER_INPUT);
  const summary = result.metadata.liverDualInput;
  assert.ok(summary.arterialPhasePeakTimeS < summary.portalPhasePeakTimeS, "arterial phase must peak before the portal phase");
  assert.ok(summary.hepaticArteryPeakTimeS < summary.portalVeinPeakTimeS, "C_HA must peak before C_PV");
  assert.ok(summary.arterialPhasePeakHu < summary.portalPhasePeakHu, "portal-phase parenchyma enhancement must dominate");
});

test("P6 liver dual input: the arterial-phase parenchyma comes from both chains", () => {
  const result = simulate(LIVER_INPUT);
  const summary = result.metadata.liverDualInput;
  // In the early window the parenchyma curve is a genuine mix, not a copy of
  // either chain: it sits strictly between the weighted arterial contribution
  // and the arterial-only curve.
  assert.ok(summary.arterialPhasePeakMgMl > 0);
  const atArterialPeak = result.points[summary.arterialPhasePeakIndex];
  assert.ok(atArterialPeak.portalRoiMgMl > 0, "the portal chain must already contribute in the arterial window");
  assert.ok(atArterialPeak.roiMgMl > atArterialPeak.arterialRoiMgMl * LIVER_DUAL_INPUT_PARAMETERS.arterialWeight);
  assert.ok(atArterialPeak.roiMgMl < atArterialPeak.arterialRoiMgMl);
});

// --- property + differential ---------------------------------------------------------

test("P6 liver property: both chains and the combined curve stay non-negative and finite", () => {
  const result = simulate(LIVER_INPUT);
  for (const point of result.points) {
    for (const key of ["arterialRoiMgMl", "portalRoiMgMl", "roiMgMl", "hu"]) {
      assert.ok(Number.isFinite(point[key]), `non-finite ${key} at ${point.tS}s`);
      assert.ok(point[key] >= 0, `negative ${key} at ${point.tS}s`);
    }
  }
});

test("P6 liver differential: the dual input never changes the CCTA/CTPA frozen baselines", () => {
  for (const [scenario, baseline] of [["ccta", 505.5084], ["ctpa", 700.7421]]) {
    const result = simulate({ ...createDefaultInput(), scenario, evaluationId: scenario });
    assert.equal(result.metadata.dualInput, null, `${scenario} must not carry a dual input`);
    assert.ok(Math.abs(result.metrics.peakHu - baseline) < 1e-4, `${scenario} baseline drifted`);
  }
});

test("P6 liver differential: the liver peak is deterministic across runs", () => {
  const a = simulate(LIVER_INPUT);
  const b = simulate(LIVER_INPUT);
  assert.equal(a.metrics.peakHu, b.metrics.peakHu);
  assert.deepEqual(a.metadata.liverDualInput.summary, b.metadata.liverDualInput.summary);
});

test("P6 liver gate isolation: the gate report is a pure function of the curves", () => {
  const result = simulate(LIVER_INPUT);
  const again = evaluateLiverDualInputGates({ points: result.points, parameters: LIVER_DUAL_INPUT_PARAMETERS });
  assert.deepEqual(again, result.metadata.liverDualInput.gates);
});
