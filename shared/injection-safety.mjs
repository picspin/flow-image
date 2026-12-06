/*
 * P7 injection-safety indicators (advisory only).
 *
 * The inverse calculation already reports HU, CNR, and total system pressure.
 * This module adds the safety indicators that a power injection raises, derived
 * from the SAME L1 path the pressure gate uses: Hagen-Poiseuille friction plus
 * local losses plus the hard pressure cutoff. It adds no new physics — it reads
 * the pressure the engine already solved and compares the planned rate against
 * the cannula's rated maximum.
 *
 * WHAT THIS IS NOT: a diagnosis, a contraindication, or a clinical instruction.
 * Every output is labeled `advisory`; clinical judgment decides. The gauge
 * ratings and complication rates are published reference values, not local
 * measurements, and none of them is validated in this repository.
 *
 * Anchors recorded below (all published, none locally validated):
 *   - ACR Manual on Contrast Media: 20G or larger preferred for >= 3 mL/s; 22G
 *     may tolerate up to 5 mL/s; peripheral hand/wrist no more than 1.5 mL/s;
 *     antecubital site preferred; extravasation 0.1-1.2% of power injections.
 *   - BD Venflon technical data sheet: rated maxima by gauge and viscosity band,
 *     22G 4.5 mL/s up to 11.8 cP and 3.0 mL/s up to 27.5 cP; 20G 9.0 and 6.0;
 *     18G 13.0 and 9.0; pressure limit 325 psi.
 *   - Prospective iomeprol 400 study: complication rates 22G 1.48% at 1-3.5 mL/s,
 *     20G 0.81% at 1.5-5 mL/s, 18G 0.26% at 2-6 mL/s.
 *
 * The 325 psi BD limit and the engine's 300 psi hard cutoff are BOTH recorded and
 * deliberately NOT reconciled: the engine's cutoff is the modeled injector limit,
 * the Venflon figure is the cannula's rated limit. The narrower of the two is
 * what the margin is reported against, and the discrepancy stays visible.
 */

export const INJECTION_SAFETY_VERSION = "injection-safety-v1";

/** The only class this module may claim. */
export const SAFETY_CLASS = "advisory";

const PSI_PER_PA = 1 / 6894.757293168;

/** The engine's modeled injector hard cutoff (see shared/zero-d.mjs). */
export const ENGINE_PRESSURE_LIMIT_PSI = 300;

/** The cannula's rated pressure limit (BD Venflon technical data sheet). */
export const VENFLON_PRESSURE_LIMIT_PSI = 325;

/** Viscosity above which the cannula's lower rated maximum applies (BD Venflon). */
export const HIGH_VISCOSITY_CP = 11.8;

/** Contrast volume above which the volume flag is raised (a modelling choice, not a published rule). */
export const HIGH_VOLUME_ML = 80;

/**
 * BD Venflon rated maxima by gauge. A gauge absent from this table has no
 * published rating in the source consulted and is therefore never treated as
 * rated: `ratedMaxMlS` is null and any powered rate flags.
 */
export const GAUGE_RATINGS = Object.freeze({
  "18G": Object.freeze({ gauge: "18G", innerDiameterMm: 0.95, ratedMaxMlS: 13.0, ratedMaxHighViscosityMlS: 9.0, highViscosityBandCp: 27.5 }),
  "20G": Object.freeze({ gauge: "20G", innerDiameterMm: 0.75, ratedMaxMlS: 9.0, ratedMaxHighViscosityMlS: 6.0, highViscosityBandCp: 27.5 }),
  "22G": Object.freeze({ gauge: "22G", innerDiameterMm: 0.55, ratedMaxMlS: 4.5, ratedMaxHighViscosityMlS: 3.0, highViscosityBandCp: 27.5 })
});

/** ACR Manual on Contrast Media guidance, recorded as data. */
export const ACR_GUIDANCE = Object.freeze({
  source: "ACR Manual on Contrast Media (American College of Radiology Committee on Drugs and Contrast Media).",
  preferredMinGaugeForThreeMlS: "20G",
  twentyTwoGaugeMaxMlS: 5.0,
  peripheralHandOrWristMaxMlS: 1.5,
  preferredSite: "antecubital",
  powerInjectionExtravasationLowFraction: 0.001,
  powerInjectionExtravasationHighFraction: 0.012
});

/** Prospective iomeprol 400 complication rates by gauge (published reference values). */
export const IOMEPROL_400_COMPLICATION_RATES = Object.freeze({
  source: "Prospective iomeprol 400 study: complication rates by cannula gauge.",
  "22G": Object.freeze({ gauge: "22G", rateRangeMlS: Object.freeze([1, 3.5]), complicationFraction: 0.0148 }),
  "20G": Object.freeze({ gauge: "20G", rateRangeMlS: Object.freeze([1.5, 5]), complicationFraction: 0.0081 }),
  "18G": Object.freeze({ gauge: "18G", rateRangeMlS: Object.freeze([2, 6]), complicationFraction: 0.0026 })
});

/** The published anchors, so a reader can see every number's origin. */
export function injectionSafetyAnchors() {
  return Object.freeze([
    Object.freeze({
      id: "acr_manual",
      source: ACR_GUIDANCE.source,
      claim: "20G or larger preferred for 3 mL/s or higher; 22G may tolerate up to 5 mL/s; peripheral hand or wrist no more than 1.5 mL/s; antecubital site preferred; extravasation 0.1-1.2% of power injections.",
      provenanceClass: "literature_estimate",
      locallyValidated: false
    }),
    Object.freeze({
      id: "bd_venflon",
      source: "BD Venflon technical data sheet.",
      claim: "Rated maxima by gauge and viscosity band: 22G 4.5 mL/s up to 11.8 cP and 3.0 mL/s up to 27.5 cP; 20G 9.0 and 6.0; 18G 13.0 and 9.0; pressure limit 325 psi.",
      provenanceClass: "literature_estimate",
      locallyValidated: false
    }),
    Object.freeze({
      id: "iomeprol_400",
      source: "Prospective iomeprol 400 study of power-injection complications.",
      claim: "Complication rates: 22G 1.48% at 1-3.5 mL/s, 20G 0.81% at 1.5-5 mL/s, 18G 0.26% at 2-6 mL/s.",
      provenanceClass: "literature_estimate",
      locallyValidated: false
    })
  ]);
}

function finite(value, label) { if (!Number.isFinite(value)) throw new Error(`${label} must be a finite number`); return value; }

/** The velocity head at the needle tip: rho v^2 / 2, expressed in psi. */
export function dynamicPressurePsi({ innerDiameterMm, densityKgM3, flowMlS }) {
  [innerDiameterMm, densityKgM3, flowMlS].forEach((value, index) => finite(value, `dynamic pressure parameter ${index}`));
  if (!(innerDiameterMm > 0) || !(densityKgM3 > 0) || flowMlS < 0) throw new Error("Invalid needle-tip dynamic-pressure input.");
  const diameterM = innerDiameterMm / 1000;
  const areaM2 = Math.PI * (diameterM / 2) ** 2;
  const velocityMps = (flowMlS * 1e-6) / areaM2;
  return (densityKgM3 * velocityMps ** 2 / 2) * PSI_PER_PA;
}

/**
 * Assess one injection against the published safety anchors. Pure: it takes the
 * solved pressure and the planned rate and returns indicators, never a decision.
 */
export function assessInjectionSafety({
  catheter, plannedRateMlS, effectiveRateMlS = plannedRateMlS, contrastVolumeMl,
  viscosityMpaS, densityKgM3, pressure, pressureLimitPsi = ENGINE_PRESSURE_LIMIT_PSI
} = {}) {
  if (!catheter) throw new Error("injection safety needs a catheter");
  finite(plannedRateMlS, "plannedRateMlS");
  finite(viscosityMpaS, "viscosityMpaS");
  if (!pressure || !Number.isFinite(pressure.totalPsi)) throw new Error("injection safety needs the solved system pressure");

  const rating = GAUGE_RATINGS[catheter.gauge] ?? null;
  const highViscosity = viscosityMpaS > HIGH_VISCOSITY_CP;
  const ratedMaxMlS = rating ? (highViscosity ? rating.ratedMaxHighViscosityMlS : rating.ratedMaxMlS) : null;
  const rateWithinRating = ratedMaxMlS != null && plannedRateMlS <= ratedMaxMlS + 1e-9;
  const rateMarginMlS = ratedMaxMlS == null ? null : ratedMaxMlS - plannedRateMlS;

  const needleTipPressurePsi = dynamicPressurePsi({ innerDiameterMm: catheter.innerDiameterMm, densityKgM3, flowMlS: effectiveRateMlS });
  const pressureMarginPsi = pressureLimitPsi - pressure.totalPsi;
  const complication = IOMEPROL_400_COMPLICATION_RATES[catheter.gauge] ?? null;

  const flags = [];
  if (!rateWithinRating) flags.push({ id: "rate_exceeds_gauge_rating", severity: "high", plannedRateMlS, ratedMaxMlS });
  if (highViscosity) flags.push({ id: "high_viscosity", severity: "moderate", viscosityMpaS, highViscosityCp: HIGH_VISCOSITY_CP });
  if (Number.isFinite(contrastVolumeMl) && contrastVolumeMl > HIGH_VOLUME_ML) flags.push({ id: "high_volume", severity: "moderate", contrastVolumeMl, highVolumeMl: HIGH_VOLUME_ML });
  if (pressureMarginPsi <= 0) flags.push({ id: "pressure_limit_reached", severity: "high", pressureMarginPsi });

  const riskLevel = flags.some((flag) => flag.severity === "high") ? "high" : flags.length ? "moderate" : "low";

  return Object.freeze({
    version: INJECTION_SAFETY_VERSION,
    safetyClass: SAFETY_CLASS,
    advisory: true,
    isDiagnosis: false,
    gauge: catheter.gauge,
    ratedMaxMlS,
    ratedMaxHighViscosityMlS: rating?.ratedMaxHighViscosityMlS ?? null,
    viscosityMpaS,
    viscosityBand: highViscosity ? "high" : "low",
    highViscosityCp: HIGH_VISCOSITY_CP,
    plannedRateMlS,
    effectiveRateMlS,
    rateWithinRating,
    rateMarginMlS,
    needleTipPressurePsi,
    totalPressurePsi: pressure.totalPsi,
    pressureLimitPsi,
    venflonPressureLimitPsi: VENFLON_PRESSURE_LIMIT_PSI,
    pressureMarginPsi,
    extravasationRiskFraction: complication?.complicationFraction ?? null,
    acrExtravasationRange: Object.freeze([ACR_GUIDANCE.powerInjectionExtravasationLowFraction, ACR_GUIDANCE.powerInjectionExtravasationHighFraction]),
    flags: Object.freeze(flags.map((flag) => Object.freeze(flag))),
    riskLevel
  });
}
