import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — this test was intentionally added before implementation
// of the engine functions and initially failed with a missing module/export.
import {
  CATHETERS,
  EXTENSION_DEFAULT,
  CONTRAST_AGENTS,
  PRESSURE_LIMIT_PSI,
  clampFlowToPressure,
  contrastProperties,
  hpPressurePsi,
  hydraulicPressure,
  simulate
} from "../shared/zero-d.mjs";

test("Hagen–Poiseuille catheter anchor is 23.9 psi within 2%", () => {
  const psi = hpPressurePsi({ innerDiameterMm: 0.75, lengthM: 0.032, viscosityMpaS: 8, flowMlS: 5 });
  assert.ok(Math.abs(psi - 23.9) / 23.9 < 0.02, `expected ~23.9 psi, got ${psi}`);
});

test("minor-loss anchors retain a distinct local-loss term", () => {
  const common = { viscosityMpaS: 8, densityKgM3: 1100, flowMlS: 5, fluidKind: "contrast", extension: EXTENSION_DEFAULT };
  const at20G = hydraulicPressure({ ...common, catheter: CATHETERS["20G"] });
  const at22G = hydraulicPressure({ ...common, catheter: CATHETERS["22G"] });
  assert.ok(Math.abs(at20G.minorPsi - 19) < 2, `20G local loss was ${at20G.minorPsi} psi`);
  assert.ok(Math.abs(at22G.minorPsi - 66) < 7, `22G local loss was ${at22G.minorPsi} psi`);
  assert.ok(at20G.minorPsi > 0 && at22G.minorPsi > at20G.minorPsi);
});

test("injector is constant-flow below 300 psi and pressure-clamped above it", () => {
  const base = { viscosityMpaS: 8, densityKgM3: 1100, fluidKind: "contrast", catheter: CATHETERS["20G"], extension: EXTENSION_DEFAULT };
  const below = clampFlowToPressure({ ...base, requestedFlowMlS: 5 });
  assert.equal(below.limited, false);
  assert.equal(below.effectiveFlowMlS, 5);
  const above = clampFlowToPressure({ ...base, requestedFlowMlS: 12 });
  assert.equal(above.limited, true);
  assert.ok(above.effectiveFlowMlS < 12);
  assert.ok(Math.abs(above.pressure.totalPsi - PRESSURE_LIMIT_PSI) < 0.01);
});

test("EU-primary catalog input preserves unverified cells as null", () => {
  assert.equal(CONTRAST_AGENTS.omnipaque_350.viscosityMpaS[20], 23.3);
  assert.equal(CONTRAST_AGENTS.omnipaque_350.densityGml[20], null);
  assert.throws(() => contrastProperties("omnipaque_350", 37), /not verified/);
});

test("simulation fixes exactly four 0D compartments and labels CO source", () => {
  const result = simulate();
  assert.deepEqual(Object.keys(result.volumes), ["rightHeart", "pulmonary", "leftHeart", "aorticRoot"]);
  assert.equal(result.metadata.coSource, "estimated_from_demographics");
  assert.equal(result.metadata.cbvBasis, "TBW");
  assert.equal(result.centralBloodVolumeMl, 8750);
  assert.equal(result.transportPoolVolumeMl, 847.8);
  assert.equal(result.metadata.contrastIsVariableProperty, true);
  assert.ok(result.points.some((point) => point.mixtureViscosityMpaS !== point.mixtureDensityKgM3));
});

test("CCTA and CTPA produce their distinct target curves", () => {
  const ccta = simulate({ scenario: "ccta", evaluationId: "ccta" });
  const ctpa = simulate({ scenario: "ctpa", evaluationId: "ctpa" });
  assert.notEqual(ccta.metrics.peakTimeS, ctpa.metrics.peakTimeS);
  assert.equal(ccta.metadata.evaluation.target, "aortic_root");
  assert.equal(ctpa.metadata.evaluation.target, "pulmonary_artery");
});

test("ImagingCondition carries noise constraint; EvaluationCondition carries display only", () => {
  const result = simulate({ imagingId: "pcct_cdte_40" });
  assert.ok(result.metadata.imaging.noisePenalty > 1);
  assert.ok(result.metadata.imaging.cnrReferenceMin > 0);
  assert.equal(result.metadata.evaluation.windowWidth, 800);
  assert.equal("windowWidth" in result.metadata.imaging, false);
});
