import test from "node:test";
import assert from "node:assert/strict";
import { CATHETERS, EXTENSION_DEFAULT, clampFlowToPressure, hpPressurePsi, minorLossPsi } from "../shared/zero-d.mjs";

test("differential: quadratic closed-form limiter agrees with generic monotone solver in laminar contrast case", () => {
  const requestedFlowMlS = 12;
  const viscosityMpaS = 8;
  const densityKgM3 = 1100;
  const catheter = CATHETERS["20G"];
  const frictionAtRequested =
    hpPressurePsi({ innerDiameterMm: catheter.innerDiameterMm, lengthM: catheter.lengthMm / 1000, viscosityMpaS, flowMlS: requestedFlowMlS }) +
    hpPressurePsi({ innerDiameterMm: EXTENSION_DEFAULT.innerDiameterMm, lengthM: EXTENSION_DEFAULT.lengthM, viscosityMpaS, flowMlS: requestedFlowMlS });
  const minorAtRequested = minorLossPsi({ innerDiameterMm: catheter.innerDiameterMm, minorLossK: catheter.minorLossK, densityKgM3, flowMlS: requestedFlowMlS });
  const ratio = (-frictionAtRequested + Math.sqrt(frictionAtRequested ** 2 + 4 * minorAtRequested * 300)) / (2 * minorAtRequested);
  const closedForm = requestedFlowMlS * ratio;
  const generic = clampFlowToPressure({ requestedFlowMlS, viscosityMpaS, densityKgM3, fluidKind: "contrast", catheter, extension: EXTENSION_DEFAULT });
  assert.ok(Math.abs(generic.effectiveFlowMlS - closedForm) < 1e-8);
});

test("differential: saline high-Re branch is not silently treated as Poiseuille", () => {
  const saline = clampFlowToPressure({ requestedFlowMlS: 5, viscosityMpaS: 0.7, densityKgM3: 1000, fluidKind: "saline", catheter: CATHETERS["20G"], extension: EXTENSION_DEFAULT });
  assert.equal(saline.pressure.catheterRegime, "turbulent_blasius");
  const contrast = clampFlowToPressure({ requestedFlowMlS: 5, viscosityMpaS: 8, densityKgM3: 1100, fluidKind: "contrast", catheter: CATHETERS["20G"], extension: EXTENSION_DEFAULT });
  assert.equal(contrast.pressure.catheterRegime, "laminar_hagen_poiseuille");
});
