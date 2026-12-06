import test from "node:test";
import assert from "node:assert/strict";

// P7 item 5 red-first sentinels: injection-safety indicators sit alongside HU,
// CNR, and total pressure in the inverse calculation. They come from the L1
// Hagen-Poiseuille path plus local losses plus the hard pressure cutoff, and are
// labeled ADVISORY: clinical judgment decides, this is not a diagnosis.
import {
  CATHETERS, PRESSURE_LIMIT_PSI, createDefaultInput, dynamicPressurePsi, optimizeProtocol, simulate
} from "../shared/zero-d.mjs";
import {
  ACR_GUIDANCE, GAUGE_RATINGS, INJECTION_SAFETY_VERSION, SAFETY_CLASS, VENFLON_PRESSURE_LIMIT_PSI,
  assessInjectionSafety, injectionSafetyAnchors
} from "../shared/injection-safety.mjs";

test("P7 safety: the module is versioned and labeled advisory rather than a diagnosis", () => {
  assert.match(INJECTION_SAFETY_VERSION, /^injection-safety-v\d+$/);
  assert.equal(SAFETY_CLASS, "advisory");
  const anchors = injectionSafetyAnchors();
  assert.ok(anchors.length >= 3, "the ACR / BD Venflon / iomeprol-400 anchors must all be recorded");
  assert.ok(anchors.some((anchor) => /ACR/.test(anchor.source)), "the ACR manual anchor must be present");
  assert.ok(anchors.some((anchor) => /Venflon/i.test(anchor.source)), "the BD Venflon rating must be present");
  assert.ok(anchors.some((anchor) => /iomeprol 400/i.test(anchor.source)), "the prospective iomeprol 400 study must be present");
});

test("P7 safety: the BD Venflon rated maxima and the ACR guidance are recorded as data", () => {
  assert.equal(GAUGE_RATINGS["22G"].ratedMaxMlS, 4.5);
  assert.equal(GAUGE_RATINGS["22G"].ratedMaxHighViscosityMlS, 3.0);
  assert.equal(GAUGE_RATINGS["20G"].ratedMaxMlS, 9.0);
  assert.equal(GAUGE_RATINGS["20G"].ratedMaxHighViscosityMlS, 6.0);
  assert.equal(GAUGE_RATINGS["18G"].ratedMaxMlS, 13.0);
  assert.equal(GAUGE_RATINGS["18G"].ratedMaxHighViscosityMlS, 9.0);
  assert.equal(VENFLON_PRESSURE_LIMIT_PSI, 325);
  assert.equal(ACR_GUIDANCE.peripheralHandOrWristMaxMlS, 1.5);
  assert.equal(ACR_GUIDANCE.powerInjectionExtravasationLowFraction, 0.001);
  assert.equal(ACR_GUIDANCE.powerInjectionExtravasationHighFraction, 0.012);
});

test("P7 safety: needle-tip dynamic pressure is the tip velocity head, distinct from the local loss", () => {
  const dynamic = dynamicPressurePsi({ innerDiameterMm: 0.75, densityKgM3: 1400, flowMlS: 5 });
  assert.ok(dynamic > 0, "the tip velocity head must be positive");
  // rho v^2 / 2 at 0.75 mm and 5 mL/s with rho = 1400 kg/m^3 is about 13 psi.
  assert.ok(Math.abs(dynamic - 13) < 2, `expected ~13 psi tip velocity head, saw ${dynamic}`);
  // The local loss carries the aggregate K = 1.86, so it must exceed the raw head.
  const result = simulate();
  const pressure = result.metrics.contrastPressure;
  assert.ok(pressure.minorPsi > dynamic, "the local loss must exceed the bare velocity head");
});

test("P7 safety: a default protocol is low risk and reports every indicator", () => {
  const safety = simulate().metrics.injectionSafety;
  assert.equal(safety.riskLevel, "low", "the default 20G protocol at 5 mL/s must be low risk");
  assert.equal(safety.gauge, "20G");
  assert.equal(safety.ratedMaxMlS, 9.0);
  assert.equal(safety.plannedRateMlS, 5);
  assert.equal(safety.rateWithinRating, true);
  assert.ok(safety.rateMarginMlS > 0);
  assert.ok(safety.needleTipPressurePsi > 0);
  assert.equal(safety.pressureLimitPsi, PRESSURE_LIMIT_PSI);
  assert.ok(Math.abs(safety.pressureMarginPsi - (PRESSURE_LIMIT_PSI - safety.totalPressurePsi)) < 1e-9);
  assert.equal(safety.advisory, true);
  assert.equal(safety.isDiagnosis, false);
  assert.deepEqual(safety.flags, []);
});

test("P7 safety: a rate above the gauge rating raises an extravasation flag", () => {
  const input = { ...createDefaultInput(), catheter: CATHETERS["22G"], rateMlS: 6, contrastVolumeMl: 60 };
  const safety = simulate(input).metrics.injectionSafety;
  assert.equal(safety.gauge, "22G");
  assert.equal(safety.ratedMaxMlS, 4.5);
  assert.equal(safety.rateWithinRating, false);
  assert.ok(safety.flags.some((flag) => flag.id === "rate_exceeds_gauge_rating"), "a 22G at 6 mL/s must flag the gauge rating");
  assert.equal(safety.riskLevel, "high");
});

test("P7 safety: a high-viscosity agent raises the viscosity flag without changing the gauge", () => {
  const input = { ...createDefaultInput(), catheter: CATHETERS["22G"], rateMlS: 3, contrastVolumeMl: 60 };
  const safety = simulate(input).metrics.injectionSafety;
  // Ultravist 370 at 37 C is 10.0 mPa s, below the 11.8 cP band; the low-viscosity rating applies.
  assert.equal(safety.viscosityBand, "low");
  assert.equal(safety.ratedMaxMlS, GAUGE_RATINGS["22G"].ratedMaxMlS);
  const cold = simulate({ ...input, temperatureC: 20 }).metrics.injectionSafety;
  assert.ok(cold.viscosityMpaS > 11.8, "a cold agent must exceed the low-viscosity band");
  assert.equal(cold.viscosityBand, "high");
  assert.ok(cold.flags.some((flag) => flag.id === "high_viscosity"), "a cold high-viscosity agent must flag viscosity");
});

test("P7 safety: a large contrast volume raises the volume flag", () => {
  const safety = simulate({ ...createDefaultInput(), contrastVolumeMl: 90 }).metrics.injectionSafety;
  assert.ok(safety.flags.some((flag) => flag.id === "high_volume"), "90 mL must raise the volume flag");
  assert.equal(safety.riskLevel, "moderate");
});

test("P7 safety: the inverse calculation carries the safety indicators on every candidate", () => {
  const input = { ...createDefaultInput(), scenario: "ccta", evaluationId: "ccta" };
  const proposal = optimizeProtocol(input, { targetHu: 350, minimumPlatformS: 4 });
  assert.ok(proposal, "the inverse search must return a candidate");
  assert.ok(proposal.result.metrics.injectionSafety, "every candidate must carry its safety indicators");
  assert.equal(proposal.result.metrics.injectionSafety.advisory, true);
  assert.ok(proposal.pressureOk);
  // A high-risk candidate is never preferred over an equally good safe one.
  assert.notEqual(proposal.result.metrics.injectionSafety.riskLevel, "high", "the optimizer must not propose a high-risk protocol when a safe one exists");
});

test("P7 safety: a 24G cannula has no rating and flags any powered rate", () => {
  const safety = assessInjectionSafety({
    catheter: CATHETERS["24G"], plannedRateMlS: 2, effectiveRateMlS: 2, contrastVolumeMl: 40,
    viscosityMpaS: 10, densityKgM3: 1400,
    pressure: { totalPsi: 50, minorPsi: 5 }, pressureLimitPsi: PRESSURE_LIMIT_PSI
  });
  assert.equal(safety.ratedMaxMlS, null);
  assert.equal(safety.rateWithinRating, false);
  assert.ok(safety.flags.some((flag) => flag.id === "rate_exceeds_gauge_rating"));
  assert.equal(safety.riskLevel, "high");
});
