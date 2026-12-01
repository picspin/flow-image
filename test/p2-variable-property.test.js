import test from "node:test";
import assert from "node:assert/strict";

// verify-loop sentinel — written before the P2 variable-property module existed.
import { MIXTURE_SPECIES, gravityStratification, variablePropertyTransport, assertVariablePropertyAvailable } from "../shared/variable-property.mjs";
import { buildCleanMesh } from "../shared/geometry-builders.mjs";
import { CONTRAST_AGENTS, SALINE_VISCOSITY_MPA_S } from "../shared/zero-d.mjs";

test("the P1 variable-property guard is lifted for P2 and no longer throws", () => {
  assert.doesNotThrow(() => assertVariablePropertyAvailable());
  assert.equal(MIXTURE_SPECIES.variable_property, "variable_property");
  assert.equal(MIXTURE_SPECIES.passive, "passive");
});

test("gravity stratification produces a stable iodine-rich layer below the interface", () => {
  const result = gravityStratification({ iodineTopMgMl: 1, iodineBottomMgMl: 8, gapMm: 10, densityTopKgM3: 1030, densityBottomKgM3: 1100 });
  assert.ok(result.interfaceMm > 0 && result.interfaceMm < 10, "interface must sit inside the gap");
  assert.ok(result.richLayerBelow === true, "the denser contrast layer must settle below");
  assert.ok(result.rayleighTaylorStable === true, "a denser layer below is gravitationally stable");
  assert.ok(result.separationIndex > 0, "separation index must be positive when layered");
});

test("a horizontally uniform column does not stratify", () => {
  const result = gravityStratification({ iodineTopMgMl: 5, iodineBottomMgMl: 5, gapMm: 10, densityTopKgM3: 1060, densityBottomKgM3: 1060 });
  assert.equal(result.richLayerBelow, false);
  assert.ok(Math.abs(result.separationIndex) < 1e-9);
});

test("variable-property transport lowers the ROI peak versus the passive baseline (viscosity dispersion)", () => {
  const aif = Array.from({ length: 80 }, (_, i) => ({ tS: i * 0.5, mgIml: i < 24 ? 6 : Math.max(0, 6 - (i - 24) * 0.4) }));
  const passive = variablePropertyTransport({ aif, geometry: "stenosis_75", species: MIXTURE_SPECIES.passive });
  const variable = variablePropertyTransport({ aif, geometry: "stenosis_75", species: MIXTURE_SPECIES.variable_property });
  assert.ok(variable.metrics.roiPeakMgMl < passive.metrics.roiPeakMgMl, "variable properties must further attenuate the ROI peak");
  assert.ok(variable.metrics.mixtureViscosityMpaS.length === aif.length);
});

test("variable-property transport is deterministic and never creates mass", () => {
  const aif = Array.from({ length: 60 }, (_, i) => ({ tS: i * 0.5, mgIml: Math.max(0, Math.sin((i / 60) * Math.PI)) * 7 }));
  const a = variablePropertyTransport({ aif, geometry: "aneurysm", species: MIXTURE_SPECIES.variable_property });
  const b = variablePropertyTransport({ aif, geometry: "aneurysm", species: MIXTURE_SPECIES.variable_property });
  assert.equal(JSON.stringify(a.points), JSON.stringify(b.points));
  const inletPeak = Math.max(...aif.map((p) => p.mgIml));
  assert.ok(a.metrics.roiPeakMgMl <= inletPeak + 1e-9);
  assert.ok(a.points.every((p) => p.roiMgMl >= 0));
});

test("mixture viscosity interpolates between saline and the agent by local concentration", () => {
  const aif = Array.from({ length: 40 }, (_, i) => ({ tS: i * 0.5, mgIml: 10 }));
  const result = variablePropertyTransport({ aif, geometry: "straight", species: MIXTURE_SPECIES.variable_property, agentId: "ultravist_370", temperatureC: 37 });
  const agentViscosity = CONTRAST_AGENTS.ultravist_370.viscosityMpaS[37];
  const peakViscosity = Math.max(...result.metrics.mixtureViscosityMpaS);
  assert.ok(peakViscosity <= agentViscosity + 1e-9, "mixture viscosity cannot exceed pure contrast viscosity");
  assert.ok(peakViscosity >= SALINE_VISCOSITY_MPA_S - 1e-9, "mixture viscosity cannot fall below saline viscosity");
});

test("the stratification demo reproduces a liquid-liquid level in an aneurysm sac", () => {
  const mesh = buildCleanMesh("aneurysm");
  const result = gravityStratification({ iodineTopMgMl: 0.8, iodineBottomMgMl: 6.5, gapMm: 16, densityTopKgM3: 1025, densityBottomKgM3: 1120, geometryId: "aneurysm" });
  assert.equal(result.geometryId, "aneurysm");
  assert.equal(result.richLayerBelow, true);
  assert.ok(result.interfaceMm > 0 && result.interfaceMm < 16);
  assert.ok(mesh.faces.length > 0);
});
