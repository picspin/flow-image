/*
 * Research-only 0D contrast transport engine.
 *
 * The model is intentionally a transparent, lumped four-compartment model:
 * peripheral venous input -> right heart -> pulmonary circulation -> left heart /
 * aortic root. Contrast is not represented as a passive scalar: the injection
 * module applies temperature-dependent contrast properties and reports the
 * viscosity/density mixing state used at every injection step.
 *
 * This module is platform-neutral ESM: the web app and the Mini Program adapter
 * consume exactly this file. It is not clinical decision support.
 *
 * The conditioned virtual-HU conversion and the imaging-condition registry live
 * in ./imaging.mjs and are re-exported here for backward compatibility. HU is
 * still C -> HU | ImagingCondition; this module only forwards to that module.
 */

import { EVALUATION_CONDITIONS, IMAGING_CONDITIONS, concentrationToHu, getEvaluationCondition, getEvaluationKernel, getImagingCondition, patientAttenuationFactor } from "./imaging.mjs";
import { bifurcationCalibrationStatus } from "./transfer-kernels.mjs";
import { LIVER_DUAL_INPUT_PARAMETERS, buildLiverDualInputSummary } from "./liver-dual-input.mjs";
import { assessInjectionSafety, dynamicPressurePsi } from "./injection-safety.mjs";

export { dynamicPressurePsi };

export { EVALUATION_CONDITIONS, IMAGING_CONDITIONS, patientAttenuationFactor };

export const PSI_PER_PA = 1 / 6894.757293168;
export const PA_PER_PSI = 6894.757293168;
export const BLOOD_DENSITY_KG_M3 = 1060;
export const BLOOD_VISCOSITY_MPA_S = 3.5;
export const SALINE_DENSITY_KG_M3 = 1000;
export const SALINE_VISCOSITY_MPA_S = 0.7;
export const PRESSURE_LIMIT_PSI = 300;

const EPSILON = 1e-12;

/** Catalog-derived EU-primary values only. Null means the catalog cell was unverified. */
export const CONTRAST_AGENTS = Object.freeze({
  ultravist_300: {
    id: "ultravist_300", name: "Ultravist 300", genericName: "Iopromide",
    manufacturer: "Bayer", region: "EU SmPC", iodineMgMl: 300,
    viscosityMpaS: { 20: 8.9, 37: 4.7 }, densityGml: { 20: 1.328, 37: 1.322 },
    osmolalityMosmKg: 590, sourceStatus: "verified"
  },
  ultravist_370: {
    id: "ultravist_370", name: "Ultravist 370", genericName: "Iopromide",
    manufacturer: "Bayer", region: "EU SmPC", iodineMgMl: 370,
    viscosityMpaS: { 20: 22.0, 37: 10.0 }, densityGml: { 20: 1.409, 37: 1.399 },
    osmolalityMosmKg: 770, sourceStatus: "verified"
  },
  omnipaque_300: {
    id: "omnipaque_300", name: "Omnipaque 300", genericName: "Iohexol",
    manufacturer: "GE HealthCare", region: "EU SmPC", iodineMgMl: 300,
    viscosityMpaS: { 20: 11.6, 37: 6.1 }, densityGml: { 20: null, 37: null },
    specificGravity37: 1.349, osmolalityMosmKg: 640, sourceStatus: "partially_verified"
  },
  omnipaque_350: {
    id: "omnipaque_350", name: "Omnipaque 350", genericName: "Iohexol",
    manufacturer: "GE HealthCare", region: "EU SmPC", iodineMgMl: 350,
    viscosityMpaS: { 20: 23.3, 37: 10.6 }, densityGml: { 20: null, 37: null },
    specificGravity37: 1.406, osmolalityMosmKg: 780, sourceStatus: "partially_verified"
  },
  visipaque_270: {
    // Added in P7. The EU SmPC lists no density for iodixanol; the US FDA label
    // gives specific density, so this concentration becomes selectable. Its
    // viscosity differs from the operator table (flagged in contrast-catalog.mjs).
    id: "visipaque_270", name: "Visipaque 270", genericName: "Iodixanol",
    manufacturer: "GE HealthCare", region: "EU SmPC viscosity / US FDA density", iodineMgMl: 270,
    viscosityMpaS: { 20: 11.3, 37: 5.8 }, densityGml: { 20: 1.314, 37: 1.303 },
    osmolalityMosmKg: 290, sourceStatus: "verified"
  },
  visipaque_320: {
    id: "visipaque_320", name: "Visipaque 320", genericName: "Iodixanol",
    manufacturer: "GE HealthCare", region: "EU SmPC / US FDA density", iodineMgMl: 320,
    viscosityMpaS: { 20: 25.4, 37: 11.4 }, densityGml: { 20: 1.369, 37: 1.356 },
    osmolalityMosmKg: 290, sourceStatus: "verified"
  },
  isovue_300: {
    // Added in P7; density landed in the 2026-12-06 gapfill from the EU Iopamiro
    // SmPC (density 1.335 at 20 C / 1.328 at 37 C), so it is now selectable. The
    // US FDA label gives specific gravity at 37 C (1.339), a different quantity
    // kept as the labelled substitute input (difference D9), not converted.
    id: "isovue_300", name: "Isovue 300", genericName: "Iopamidol",
    manufacturer: "Bracco", region: "EU Iopamiro SmPC density / US FDA label", iodineMgMl: 300,
    viscosityMpaS: { 20: 8.8, 37: 4.7 }, densityGml: { 20: 1.335, 37: 1.328 },
    specificGravity37: 1.339, osmolalityMosmKg: 616, sourceStatus: "verified"
  },
  isovue_370: {
    // Density from the same EU Iopamiro SmPC (1.415 at 20 C / 1.405 at 37 C); the
    // US specific gravity at 37 C (1.405) is numerically equal, so no difference
    // is registered for this concentration.
    id: "isovue_370", name: "Isovue 370", genericName: "Iopamidol",
    manufacturer: "Bracco", region: "EU Iopamiro SmPC density / US FDA label", iodineMgMl: 370,
    viscosityMpaS: { 20: 20.9, 37: 9.4 }, densityGml: { 20: 1.415, 37: 1.405 },
    specificGravity37: 1.405, osmolalityMosmKg: 796, sourceStatus: "verified"
  },
  iomeron_300: {
    // Density at 20 C landed in the 2026-12-06 gapfill from the US FDA IOMERVU
    // label (d20/4 = 1.334). The EU Core SPC lists no density, so this is a
    // US-label value by convention, and the 37 C cell stays null.
    id: "iomeron_300", name: "Iomeron 300", genericName: "Iomeprol",
    manufacturer: "Bracco", region: "EU SmPC (mean +/- 95% CI) / US IOMERVU label density", iodineMgMl: 300,
    viscosityMpaS: { 20: 8.1, 37: 4.5 }, densityGml: { 20: 1.334, 37: null },
    osmolalityMosmKg: 521, sourceStatus: "partially_verified"
  },
  iomeron_350: {
    id: "iomeron_350", name: "Iomeron 350", genericName: "Iomeprol",
    manufacturer: "Bracco", region: "EU SmPC / US IOMERVU label density", iodineMgMl: 350,
    viscosityMpaS: { 20: 14.5, 37: 7.5 }, densityGml: { 20: 1.390, 37: null },
    osmolalityMosmKg: 618, sourceStatus: "partially_verified"
  },
  iomeron_400: {
    id: "iomeron_400", name: "Iomeron 400", genericName: "Iomeprol",
    manufacturer: "Bracco", region: "EU SmPC / US IOMERVU label density", iodineMgMl: 400,
    viscosityMpaS: { 20: 27.5, 37: 12.6 }, densityGml: { 20: 1.446, 37: null },
    osmolalityMosmKg: 726, sourceStatus: "partially_verified"
  },
  xenetix_300: {
    id: "xenetix_300", name: "Xenetix 300", genericName: "Iobitridol",
    manufacturer: "Guerbet", region: "EU SmPC", iodineMgMl: 300,
    viscosityMpaS: { 20: 11, 37: 6 }, densityGml: { 20: null, 37: null },
    osmolalityMosmKg: 695, sourceStatus: "partially_verified"
  },
  xenetix_350: {
    id: "xenetix_350", name: "Xenetix 350", genericName: "Iobitridol",
    manufacturer: "Guerbet", region: "EU SmPC", iodineMgMl: 350,
    viscosityMpaS: { 20: 21.0, 37: 10.0 }, densityGml: { 20: null, 37: null },
    osmolalityMosmKg: 915, sourceStatus: "partially_verified"
  },
  optiray_300: {
    // The EU SmPC is primary for osmolality (645 mOsm/kg); the US FDA label's
    // 651 mOsm/kg stays registered in contrast-catalog.mjs. Its 25 C viscosity
    // and 37 C specific gravity do NOT supply missing density cells.
    id: "optiray_300", name: "Optiray 300", genericName: "Ioversol",
    manufacturer: "Guerbet", region: "EU SmPC osmolality / US FDA label", iodineMgMl: 300,
    viscosityMpaS: { 20: null, 37: 5.5 }, densityGml: { 20: null, 37: null },
    specificGravity37: 1.352, osmolalityMosmKg: 645, sourceStatus: "partially_verified"
  },
  optiray_320: {
    id: "optiray_320", name: "Optiray 320", genericName: "Ioversol",
    manufacturer: "Guerbet", region: "EU SmPC osmolality / US FDA label", iodineMgMl: 320,
    viscosityMpaS: { 20: null, 37: 5.8 }, densityGml: { 20: null, 37: null },
    specificGravity37: 1.371, osmolalityMosmKg: 700, sourceStatus: "partially_verified"
  },
  optiray_350: {
    id: "optiray_350", name: "Optiray 350", genericName: "Ioversol",
    manufacturer: "Guerbet", region: "EU SmPC osmolality / US FDA label", iodineMgMl: 350,
    viscosityMpaS: { 20: null, 37: 9.0 }, densityGml: { 20: null, 37: null },
    specificGravity37: 1.405, osmolalityMosmKg: 780, sourceStatus: "partially_verified"
  }
});

export const CATHETERS = Object.freeze({
  "18G": { gauge: "18G", innerDiameterMm: 0.95, lengthMm: 32, minorLossK: 1.86 },
  "20G": { gauge: "20G", innerDiameterMm: 0.75, lengthMm: 32, minorLossK: 1.86 },
  "22G": { gauge: "22G", innerDiameterMm: 0.55, lengthMm: 32, minorLossK: 1.86 },
  "24G": { gauge: "24G", innerDiameterMm: 0.40, lengthMm: 32, minorLossK: 1.86 }
});

export const EXTENSION_DEFAULT = Object.freeze({
  name: "Injector extension", innerDiameterMm: 1.5, lengthM: 1.2, minorLossK: 0
});

function assertFinite(value, label) {
  if (!Number.isFinite(value)) throw new Error(`${label} must be a finite number`);
}

function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

export function interpolateTemperature(table, temperatureC, label = "property") {
  assertFinite(temperatureC, "temperatureC");
  const low = table[20]; const high = table[37];
  if (low == null || high == null) throw new Error(`${label} is not verified at both 20°C and 37°C; interpolation is forbidden.`);
  if (temperatureC < 20 || temperatureC > 37) throw new Error(`${label} temperature must be within the verified 20°C–37°C range.`);
  return low + ((temperatureC - 20) / 17) * (high - low);
}

export function contrastProperties(agentId, temperatureC) {
  const agent = CONTRAST_AGENTS[agentId];
  if (!agent) throw new Error(`Unknown contrast agent: ${agentId}`);
  return {
    agent,
    temperatureC,
    viscosityMpaS: interpolateTemperature(agent.viscosityMpaS, temperatureC, `${agent.name} viscosity`),
    densityKgM3: interpolateTemperature(agent.densityGml, temperatureC, `${agent.name} density`) * 1000,
    iodineMgMl: agent.iodineMgMl
  };
}

export function hpPressurePsi({ innerDiameterMm, lengthM, viscosityMpaS, flowMlS }) {
  [innerDiameterMm, lengthM, viscosityMpaS, flowMlS].forEach((v, i) => assertFinite(v, `hp parameter ${i}`));
  if (innerDiameterMm <= 0 || lengthM < 0 || viscosityMpaS <= 0 || flowMlS < 0) throw new Error("Invalid Hagen–Poiseuille input.");
  const radiusM = innerDiameterMm / 2000;
  const viscosityPaS = viscosityMpaS / 1000;
  const flowM3S = flowMlS * 1e-6;
  return (8 * viscosityPaS * lengthM * flowM3S) / (Math.PI * radiusM ** 4) * PSI_PER_PA;
}

export function reynoldsNumber({ innerDiameterMm, viscosityMpaS, densityKgM3, flowMlS }) {
  const diameterM = innerDiameterMm / 1000;
  const areaM2 = Math.PI * (diameterM / 2) ** 2;
  const velocity = (flowMlS * 1e-6) / areaM2;
  return densityKgM3 * velocity * diameterM / (viscosityMpaS / 1000);
}

export function turbulentPressurePsi({ innerDiameterMm, lengthM, viscosityMpaS, densityKgM3, flowMlS }) {
  const diameterM = innerDiameterMm / 1000;
  const areaM2 = Math.PI * (diameterM / 2) ** 2;
  const velocity = (flowMlS * 1e-6) / areaM2;
  const re = reynoldsNumber({ innerDiameterMm, viscosityMpaS, densityKgM3, flowMlS });
  if (re < EPSILON || flowMlS === 0) return 0;
  const frictionFactor = 0.3164 / Math.pow(re, 0.25); // Blasius smooth-pipe correlation
  return frictionFactor * (lengthM / diameterM) * (densityKgM3 * velocity ** 2 / 2) * PSI_PER_PA;
}

export function segmentPressure({ segment, viscosityMpaS, densityKgM3, flowMlS, fluidKind }) {
  const re = reynoldsNumber({ innerDiameterMm: segment.innerDiameterMm, viscosityMpaS, densityKgM3, flowMlS });
  // Contrast is modelled with the specified H–P friction branch for the P0
  // injection constraint. A low-viscosity saline flush can exceed Re=4000, at
  // which point Poiseuille is invalid and this branch switches to Blasius.
  const useTurbulent = fluidKind === "saline" && re >= 4000;
  const frictionPsi = useTurbulent
    ? turbulentPressurePsi({ innerDiameterMm: segment.innerDiameterMm, lengthM: segment.lengthM, viscosityMpaS, densityKgM3, flowMlS })
    : hpPressurePsi({ innerDiameterMm: segment.innerDiameterMm, lengthM: segment.lengthM, viscosityMpaS, flowMlS });
  return { frictionPsi, reynolds: re, regime: useTurbulent ? "turbulent_blasius" : "laminar_hagen_poiseuille" };
}

export function minorLossPsi({ innerDiameterMm, minorLossK, densityKgM3, flowMlS }) {
  const diameterM = innerDiameterMm / 1000;
  const areaM2 = Math.PI * (diameterM / 2) ** 2;
  const velocityMps = flowMlS * 1e-6 / areaM2;
  return (minorLossK * densityKgM3 * velocityMps ** 2 / 2) * PSI_PER_PA;
}

export function hydraulicPressure({ flowMlS, viscosityMpaS, densityKgM3, fluidKind, catheter, extension }) {
  const cath = { innerDiameterMm: catheter.innerDiameterMm, lengthM: catheter.lengthMm / 1000 };
  const ext = { innerDiameterMm: extension.innerDiameterMm, lengthM: extension.lengthM };
  const catheterResult = segmentPressure({ segment: cath, viscosityMpaS, densityKgM3, flowMlS, fluidKind });
  const extensionResult = segmentPressure({ segment: ext, viscosityMpaS, densityKgM3, flowMlS, fluidKind });
  const localPsi = minorLossPsi({ innerDiameterMm: catheter.innerDiameterMm, minorLossK: catheter.minorLossK, densityKgM3, flowMlS });
  return {
    catheterPsi: catheterResult.frictionPsi, extensionPsi: extensionResult.frictionPsi, minorPsi: localPsi,
    totalPsi: catheterResult.frictionPsi + extensionResult.frictionPsi + localPsi,
    catheterReynolds: catheterResult.reynolds, extensionReynolds: extensionResult.reynolds,
    catheterRegime: catheterResult.regime, extensionRegime: extensionResult.regime
  };
}

/** Solve a*Q²+b*Q-P=0 for the hard pressure clamp. */
export function clampFlowToPressure({ requestedFlowMlS, pressureLimitPsi = PRESSURE_LIMIT_PSI, viscosityMpaS, densityKgM3, fluidKind, catheter, extension }) {
  const requested = hydraulicPressure({ flowMlS: requestedFlowMlS, viscosityMpaS, densityKgM3, fluidKind, catheter, extension });
  if (requested.totalPsi <= pressureLimitPsi) return { effectiveFlowMlS: requestedFlowMlS, pressure: requested, limited: false };

  // Hydraulic terms are monotone in flow even with Blasius; binary solve handles both regimes.
  let low = 0; let high = requestedFlowMlS;
  for (let i = 0; i < 80; i += 1) {
    const mid = (low + high) / 2;
    const p = hydraulicPressure({ flowMlS: mid, viscosityMpaS, densityKgM3, fluidKind, catheter, extension });
    if (p.totalPsi > pressureLimitPsi) high = mid; else low = mid;
  }
  const effectiveFlowMlS = low;
  return {
    effectiveFlowMlS,
    pressure: hydraulicPressure({ flowMlS: effectiveFlowMlS, viscosityMpaS, densityKgM3, fluidKind, catheter, extension }),
    requestedPressure: requested,
    limited: true
  };
}

function jamesLbwKg({ sex, heightCm, weightKg }) {
  const [linear, quadratic] = sex === "female" ? [1.07, 148] : [1.10, 128];
  // James 1976: a·W − b·(W/H)^2, with W in kg and H in cm.
  return linear * weightKg - quadratic * (weightKg / heightCm) ** 2;
}

function boerLbwKg({ sex, heightCm, weightKg }) {
  return sex === "female"
    ? 0.252 * weightKg + 0.473 * heightCm - 48.3
    : 0.407 * weightKg + 0.267 * heightCm - 19.2;
}

/**
 * James is used where its local derivative is strictly positive; once its
 * quadratic turns over, Boer is the fallback. The monotonicity guard below
 * bridges the rare interval where Boer has not yet caught up to James's peak.
 */
export function leanBodyWeightMethod({ sex, heightCm, weightKg }) {
  assertFinite(heightCm, "heightCm"); assertFinite(weightKg, "weightKg");
  if (heightCm <= 0 || weightKg <= 0) throw new Error("Height and weight must be positive.");
  const [linear, quadratic] = sex === "female" ? [1.07, 148] : [1.10, 128];
  const jamesSlope = linear - (2 * quadratic * weightKg) / (heightCm ** 2);
  return jamesSlope > 0 ? "james" : "boer";
}

export function leanBodyWeightKg({ sex, heightCm, weightKg }) {
  const method = leanBodyWeightMethod({ sex, heightCm, weightKg });
  let raw = method === "james"
    ? jamesLbwKg({ sex, heightCm, weightKg })
    : boerLbwKg({ sex, heightCm, weightKg });
  // James can turn over before Boer reaches its peak. Bridge the transition
  // with a positive-slope envelope until the increasing Boer branch catches up.
  // This keeps the hybrid curve strictly increasing over 40–150 kg, including
  // fractional weights, independent of which CBV basis the caller selects.
  if (weightKg >= 40 && weightKg <= 150 && method === "boer") {
    const [linear, quadratic] = sex === "female" ? [1.07, 148] : [1.10, 128];
    const turnoverWeightKg = linear * (heightCm ** 2) / (2 * quadratic);
    const jamesAtTurnover = jamesLbwKg({ sex, heightCm, weightKg: turnoverWeightKg });
    const bridge = jamesAtTurnover + Math.max(0, weightKg - turnoverWeightKg) * 1e-6;
    raw = Math.max(raw, bridge);
  }
  return clamp(raw, 0.30 * weightKg, weightKg);
}

/** Weight-scaled iodine safety ceiling, retaining 22 gI at 70 kg. */
export function iodineCeilingG({ weightKg }) {
  assertFinite(weightKg, "weightKg");
  if (weightKg <= 0) throw new Error("weightKg must be positive.");
  return Math.max(22, 0.300 * weightKg);
}

export function bodySurfaceAreaM2({ heightCm, weightKg }) {
  return Math.sqrt((heightCm * weightKg) / 3600); // Mosteller
}

// Bae's contrast-enhancement model records a 5.0 L whole-blood and 40 L
// total-body-water reference for a 70 kg adult (US 5,583,902): 125 mL/kg.
// TBW now reports that full-blood value explicitly. The 0D compartments remain
// a calibrated central transport pool, whose reference capacity is retained at
// 1050 mL so changing the physiological whole-blood reporting basis does not
// silently multiply all mean transit times by 8.33. The effective transport pool
// is therefore disclosed separately in every simulation result.
export const BAE_TBW_WHOLE_BLOOD_ML_PER_KG = 125.0;
export const BAE_TBW_CENTRAL_POOL_ML_PER_KG = BAE_TBW_WHOLE_BLOOD_ML_PER_KG;
export const TRANSPORT_POOL_REFERENCE_ML = 1050;

export function estimateCentralBloodVolumeMl({ cbvBasis = "TBW", sex, heightCm, weightKg }) {
  const lbw = leanBodyWeightKg({ sex, heightCm, weightKg });
  const bsa = bodySurfaceAreaM2({ heightCm, weightKg });
  if (cbvBasis === "TBW") return BAE_TBW_WHOLE_BLOOD_ML_PER_KG * weightKg;
  if (cbvBasis === "LBW") return 15.0 * lbw;
  if (cbvBasis === "BSA") return 650 * bsa;
  throw new Error("cbvBasis must be TBW, LBW, or BSA.");
}

/**
 * Convert the selected reported basis into the calibrated four-CSTR transport
 * capacity. TBW whole blood is normalized from Bae's 125 mL/kg report to the
 * established 15 mL/kg transport anchor. LBW and BSA retain their pre-existing
 * transport parameterizations so adding the TBW reporting basis does not alter
 * either optional legacy basis.
 */
export function estimateTransportPoolVolumeMl(patient) {
  const basis = patient.cbvBasis ?? "TBW";
  const reportedBloodVolumeMl = estimateCentralBloodVolumeMl(patient);
  if (basis === "TBW") return reportedBloodVolumeMl * TRANSPORT_POOL_REFERENCE_ML / (BAE_TBW_WHOLE_BLOOD_ML_PER_KG * 70);
  return reportedBloodVolumeMl;
}

// Bae's patient-habitus fallback is the Guyton-style allometric relation
// CO = 36.36 × H(in)^0.725 × W(lb)^0.425 mL/min, followed by Bae's age term
// CO = 6500 × (1 - 0.008 × (age - 30)) mL/min for age above 30. We combine
// the terms as an L1 demographic prior; measured and test-bolus CO remain
// authoritative and bypass it. LVOT×VTI is documented as a future L2 source,
// not implemented without contemporaneous ultrasound measurements.
export function estimateCoLMin({ heightCm, weightKg, ageY, sex, heartRateBpm, coSource, measuredCoLMin }) {
  if (coSource === "measured" || coSource === "test_bolus_calibrated") {
    assertFinite(measuredCoLMin, "measuredCoLMin");
    return measuredCoLMin;
  }
  [heightCm, weightKg, ageY].forEach((value, index) => assertFinite(value, `Bae CO parameter ${index}`));
  if (heightCm <= 0 || weightKg <= 0 || ageY <= 0) throw new Error("Height, weight, and age must be positive for Bae CO.");
  const heightIn = heightCm / 2.54;
  const weightLb = weightKg * 2.2046226218;
  const habitusMlMin = 36.36 * heightIn ** 0.725 * weightLb ** 0.425;
  const ageFactor = ageY > 30 ? 1 - 0.008 * (ageY - 30) : 1;
  return clamp(habitusMlMin * ageFactor / 1000, 2.5, 8.5);
}

function transportStep(massMg, volumeMl, flowMlS, incomingMassFluxMgS, dtS) {
  // Explicit well-mixed mass balance. Cardiac output governs compartment
  // outflow; the injector's (much lower) effective rate governs input mass.
  const concentration = massMg / volumeMl;
  const outflowMg = Math.min(massMg, concentration * flowMlS * dtS);
  const inflowMg = incomingMassFluxMgS * dtS;
  return Math.max(0, massMg + inflowMg - outflowMg);
}

function sampleLinear(series, index) {
  if (index <= 0) return series[0];
  if (index >= series.length - 1) return series[series.length - 1];
  const low = Math.floor(index);
  const fraction = index - low;
  return series[low] * (1 - fraction) + series[low + 1] * fraction;
}

function gaussianKernel(sigmaS, timestepS) {
  const sigma = Math.max(sigmaS, 1e-6);
  const half = Math.max(1, Math.round((4 * sigma) / timestepS));
  const kernel = [];
  for (let i = -half; i <= half; i += 1) kernel.push(Math.exp(-((i * timestepS) ** 2) / (2 * sigma ** 2)));
  const sum = kernel.reduce((total, value) => total + value, 0);
  return kernel.map((value) => value / sum);
}

function applyTransferKernel(aif, kernel, timestepS) {
  const inlet = aif.map((point) => point.mgIml);
  const blur = gaussianKernel(kernel.dispersionS, timestepS);
  const half = (blur.length - 1) / 2;
  return aif.map((point, index) => {
    const delayedIndex = index - kernel.delayS / timestepS;
    let convolved = 0;
    for (let k = 0; k < blur.length; k += 1) convolved += sampleLinear(inlet, delayedIndex + k - half) * blur[k];
    return { tS: point.tS, mgIml: Math.max(0, kernel.attenuation * convolved) };
  });
}

function resolveTargetCurve({ aorticAif, evaluation, kernel, timestepS }) {
  const arterial = applyTransferKernel(aorticAif, kernel, timestepS);
  if (!kernel.dualInput) return { points: arterial, arterial, portal: null, dualInput: null };
  // The repository's liver plan is explicit: arterial and portal components are
  // independently delayed/dispersed and combined at the ROI average. No new
  // compartment or solver is invented here.
  const portalKernel = {
    delayS: kernel.delayS + kernel.dualInput.portalDelayS,
    dispersionS: kernel.dispersionS + kernel.dualInput.portalDispersionS,
    attenuation: kernel.attenuation * kernel.dualInput.portalAttenuation
  };
  const portal = applyTransferKernel(aorticAif, portalKernel, timestepS);
  const points = arterial.map((point, index) => ({
    tS: point.tS,
    arterialMgMl: point.mgIml,
    portalMgMl: portal[index].mgIml,
    mgIml: kernel.dualInput.arterialWeight * point.mgIml + kernel.dualInput.portalWeight * portal[index].mgIml
  }));
  return { points, arterial, portal, dualInput: kernel.dualInput, evaluation };
}

function peakIndexBy(points, key) {
  let best = 0;
  for (let index = 1; index < points.length; index += 1) if (points[index][key] > points[best][key]) best = index;
  return best;
}

function buildPhasePlan(input, contrastProps) {
  const contrastPhase = {
    kind: "contrast", volumeMl: input.contrastVolumeMl, requestedRateMlS: input.rateMlS,
    viscosityMpaS: contrastProps.viscosityMpaS, densityKgM3: contrastProps.densityKgM3,
    iodineMgMl: contrastProps.iodineMgMl
  };
  const salinePhase = {
    kind: "saline", volumeMl: input.salineVolumeMl, requestedRateMlS: input.rateMlS,
    viscosityMpaS: SALINE_VISCOSITY_MPA_S, densityKgM3: SALINE_DENSITY_KG_M3, iodineMgMl: 0
  };
  return [contrastPhase, salinePhase].map((phase) => {
    const clampResult = clampFlowToPressure({
      requestedFlowMlS: phase.requestedRateMlS, viscosityMpaS: phase.viscosityMpaS,
      densityKgM3: phase.densityKgM3, fluidKind: phase.kind, catheter: input.catheter, extension: input.extension
    });
    return { ...phase, ...clampResult, durationS: phase.volumeMl / Math.max(clampResult.effectiveFlowMlS, EPSILON) };
  });
}

/**
 * Contrast volume is stepped in 1 mL increments (the operator's dosing rule).
 * The UI slider and the inverse-optimizer grid both honor it; this helper is the
 * single definition the input boundary validates against.
 */
export const CONTRAST_VOLUME_STEP_ML = 1;
export const CONTRAST_VOLUME_MIN_ML = 20;
export const CONTRAST_VOLUME_MAX_ML = 90;
// One protocol-rate lattice for UI optimization and inverse search. The UI may
// accept an arbitrary preview rate, but every optimized candidate is drawn from
// this discrete shared grid so differential comparisons cannot drift by search
// space alone.
export const PROTOCOL_RATE_GRID_ML_S = Object.freeze([3, 3.5, 4, 4.5, 5, 5.5, 6]);
export const PROTOCOL_EVALUATION_DURATION_S = 70;
export function isContrastVolumeStep(volumeMl) {
  return Number.isFinite(volumeMl)
    && volumeMl >= CONTRAST_VOLUME_MIN_ML
    && volumeMl <= CONTRAST_VOLUME_MAX_ML
    && Number.isInteger(volumeMl / CONTRAST_VOLUME_STEP_ML);
}

export function createDefaultInput() {
  return {
    scenario: "ccta", agentId: "ultravist_370", temperatureC: 37, rateMlS: 5,
    contrastVolumeMl: 60, salineVolumeMl: 30, catheter: CATHETERS["20G"], extension: EXTENSION_DEFAULT,
    patient: { sex: "male", heightCm: 175, weightKg: 70, ageY: 60, heartRateBpm: 70, coSource: "estimated_from_demographics", measuredCoLMin: null, cbvBasis: "TBW" },
    imagingId: "pcct_cdte_70", evaluationId: "ccta", durationS: 65, timestepS: 0.25
  };
}

export function simulate(input = createDefaultInput()) {
  const p = { ...createDefaultInput(), ...input, patient: { ...createDefaultInput().patient, ...(input.patient ?? {}) } };
  if (!(Number.isFinite(p.contrastVolumeMl) && Number.isInteger(p.contrastVolumeMl / CONTRAST_VOLUME_STEP_ML))) {
    throw new Error(`contrastVolumeMl must be an integer ${CONTRAST_VOLUME_STEP_ML} mL step`);
  }
  p.catheter = input.catheter ?? CATHETERS["20G"];
  p.extension = input.extension ?? EXTENSION_DEFAULT;
  const contrast = contrastProperties(p.agentId, p.temperatureC);
  const imaging = getImagingCondition(p.imagingId);
  const evaluation = getEvaluationCondition(p.evaluationId ?? p.scenario);
  const targetKernel = getEvaluationKernel(evaluation.id);

  const coLMin = estimateCoLMin({ ...p.patient });
  const flowMlS = coLMin * 1000 / 60;
  const reportedBloodVolumeMl = estimateCentralBloodVolumeMl(p.patient);
  const transportPoolVolumeMl = estimateTransportPoolVolumeMl(p.patient);
  const phasePlan = buildPhasePlan(p, contrast);
  const totalInjectionS = phasePlan.reduce((sum, phase) => sum + phase.durationS, 0);

  // Four fixed compartments: right heart, pulmonary circulation, left heart, aortic root.
  const volumes = { rightHeart: transportPoolVolumeMl * 0.16, pulmonary: transportPoolVolumeMl * 0.44, leftHeart: transportPoolVolumeMl * 0.16, aorticRoot: transportPoolVolumeMl * 0.24 };
  let state = { rightHeart: 0, pulmonary: 0, leftHeart: 0, aorticRoot: 0 };
  const points = [];
  const dt = p.timestepS;

  for (let t = 0; t <= p.durationS + EPSILON; t += dt) {
    let elapsed = 0; let active = null;
    for (const phase of phasePlan) {
      if (t >= elapsed && t < elapsed + phase.durationS) { active = phase; break; }
      elapsed += phase.durationS;
    }
    // States are masses (mg). Each compartment receives the *outflow
    // concentration* from its immediate upstream compartment, which prevents a
    // tracer from being duplicated across the chain.
    const injectionMassFluxMgS = (active?.effectiveFlowMlS ?? 0) * (active?.iodineMgMl ?? 0);
    const rightConc = state.rightHeart / volumes.rightHeart;
    const pulmonaryConc = state.pulmonary / volumes.pulmonary;
    const leftConc = state.leftHeart / volumes.leftHeart;
    const nextRight = transportStep(state.rightHeart, volumes.rightHeart, flowMlS, injectionMassFluxMgS, dt);
    const nextPulmonary = transportStep(state.pulmonary, volumes.pulmonary, flowMlS, rightConc * flowMlS, dt);
    const nextLeft = transportStep(state.leftHeart, volumes.leftHeart, flowMlS, pulmonaryConc * flowMlS, dt);
    // The aortic root is an observation compartment: outflow leaves the P0
    // system rather than recirculating into the right heart.
    const nextAorta = transportStep(state.aorticRoot, volumes.aorticRoot, flowMlS, leftConc * flowMlS, dt);
    state = { rightHeart: nextRight, pulmonary: nextPulmonary, leftHeart: nextLeft, aorticRoot: nextAorta };

    const aorticMgMl = state.aorticRoot / volumes.aorticRoot;
    const pulmonaryArteryMgMl = state.rightHeart / volumes.rightHeart;
    // Hold the primary 0D AIF. Target-bed transfer kernels are applied after
    // the systemic compartments finish, so protocol inverse search remains 0D.
    const roiMgMl = evaluation.target === "pulmonary_artery" ? pulmonaryArteryMgMl : aorticMgMl;
    points.push({
      tS: Number(t.toFixed(3)), aorticMgMl, pulmonaryArteryMgMl, roiMgMl,
      rightHeartMassMg: state.rightHeart, pulmonaryMassMg: state.pulmonary,
      leftHeartMassMg: state.leftHeart, aorticRootMassMg: state.aorticRoot,
      injectedFluid: active?.kind ?? "blood", mixtureViscosityMpaS: active?.viscosityMpaS ?? BLOOD_VISCOSITY_MPA_S,
      mixtureDensityKgM3: active?.densityKgM3 ?? BLOOD_DENSITY_KG_M3
    });
  }

  const primaryAif = points.map((point) => ({ tS: point.tS, mgIml: evaluation.target === "pulmonary_artery" ? point.pulmonaryArteryMgMl : point.aorticMgMl }));
  const target = resolveTargetCurve({ aorticAif: primaryAif, evaluation, kernel: targetKernel, timestepS: dt });
  const attenuation = patientAttenuationFactor({ weightKg: p.patient.weightKg, detectorType: imaging.detectorType });
  const completedPoints = points.map((point, index) => {
    const targetPoint = target.points[index];
    const roiMgMl = targetPoint.mgIml;
    const hu = concentrationToHu(roiMgMl, imaging, { attenuation });
    return { ...point, roiMgMl, hu, cnrProxy: hu / imaging.noisePenalty, arterialRoiMgMl: targetPoint.arterialMgMl, portalRoiMgMl: targetPoint.portalMgMl };
  });
  const peakIndex = peakIndexBy(completedPoints, "hu");
  const peakHu = completedPoints[peakIndex].hu;
  const threshold = evaluation.targetHu;
  const timeAboveTargetS = completedPoints.filter((point) => point.hu >= threshold).length * dt;
  const cnrSatisfiesSoftConstraint = completedPoints[peakIndex].cnrProxy >= imaging.cnrReferenceMin;
  // Injection-safety indicators (advisory only): read the SAME solved pressure the
  // gate above used and compare the planned rate against the cannula's rating.
  // This adds no physics and never upgrades to a diagnosis.
  const injectionSafety = assessInjectionSafety({
    catheter: p.catheter, plannedRateMlS: p.rateMlS,
    effectiveRateMlS: phasePlan[0].effectiveFlowMlS, contrastVolumeMl: p.contrastVolumeMl,
    viscosityMpaS: contrast.viscosityMpaS, densityKgM3: contrast.densityKgM3,
    pressure: phasePlan[0].pressure, pressureLimitPsi: PRESSURE_LIMIT_PSI
  });
  // The liver is the only dual-input bed. When the dual input is present, report
  // the arterial-chain / portal-chain / combined peaks and the explicit
  // acceptance gates. The result stays labeled a literature estimate; passing
  // the gates never upgrades the provenance.
  const liverDualInput = target.dualInput
    ? buildLiverDualInputSummary({
        points: completedPoints, parameters: LIVER_DUAL_INPUT_PARAMETERS,
        huPerMgIMl: imaging.huPerMgIMl, attenuation
      })
    : null;
  return {
    metadata: {
      researchOnly: true, model: "four_compartment_0d", scenario: p.scenario,
      coSource: p.patient.coSource, cbvBasis: p.patient.cbvBasis,
      imaging, evaluation, targetKernel, bifurcationCalibration: bifurcationCalibrationStatus(targetKernel),
      dualInput: target.dualInput,
      liverDualInput,
      contrast: { id: contrast.agent.id, name: contrast.agent.name, region: contrast.agent.region, temperatureC: p.temperatureC },
      contrastIsVariableProperty: true
    },
    input: p, coLMin,
    centralBloodVolumeMl: reportedBloodVolumeMl,
    transportPoolVolumeMl,
    phasePlan, volumes, points: completedPoints,
    metrics: {
      peakHu, peakTimeS: completedPoints[peakIndex].tS, peakRoiMgMl: completedPoints[peakIndex].roiMgMl,
      timeAboveTargetS, targetHu: threshold, totalIodineG: p.contrastVolumeMl * contrast.iodineMgMl / 1000,
      totalInjectionS, effectiveContrastRateMlS: phasePlan[0].effectiveFlowMlS,
      effectiveSalineRateMlS: phasePlan[1].effectiveFlowMlS, contrastPressure: phasePlan[0].pressure,
      salinePressure: phasePlan[1].pressure, cnrProxyAtPeak: completedPoints[peakIndex].cnrProxy,
      cnrSatisfiesSoftConstraint,
      injectionSafety,
      arterialPeakMgIml: target.arterial ? target.arterial[peakIndex].mgIml : null,
      portalPeakMgIml: target.portal ? target.portal[peakIndex].mgIml : null
    }
  };
}

export function optimizeProtocol(baseInput, { targetHu, minimumPlatformS = 4, maxContrastVolumeMl = 90, maxIodineG = null, huMin: requestedHuMin = null, huMax: requestedHuMax = null, objective = "least_iodine" } = {}) {
  const candidates = [];
  const upperContrastVolumeMl = Math.min(CONTRAST_VOLUME_MAX_ML, maxContrastVolumeMl);
  // Mirror inverse safety semantics: an explicit caller cap wins; otherwise the
  // same patient-weight cap governs both discrete searches.
  const resolvedMaxIodineG = maxIodineG ?? iodineCeilingG({ weightKg: baseInput.patient?.weightKg ?? createDefaultInput().patient.weightKg });
  const evaluation = getEvaluationCondition(baseInput.evaluationId ?? baseInput.scenario ?? "ccta");
  const resolvedTargetHu = targetHu ?? evaluation.targetHu;
  // Explicit bounds let the canonical inverse path preserve a caller-declared
  // structured objective. With none supplied, retain the evaluation condition's
  // declared band (or target +/- 25 HU) used by the UI.
  const huMin = requestedHuMin ?? evaluation.minHu ?? resolvedTargetHu - 25;
  const huMax = requestedHuMax ?? evaluation.maxHu ?? resolvedTargetHu + 25;
  if (!(Number.isFinite(huMin) && Number.isFinite(huMax) && huMin < huMax)) {
    throw new Error("Protocol HU bounds must be finite with huMin < huMax.");
  }
  if (!new Set(["least_iodine", "least_rate"]).has(objective)) {
    throw new Error("Protocol objective must be least_iodine or least_rate.");
  }
  for (const rateMlS of PROTOCOL_RATE_GRID_ML_S) {
    for (let contrastVolumeMl = CONTRAST_VOLUME_MIN_ML; contrastVolumeMl <= upperContrastVolumeMl; contrastVolumeMl += CONTRAST_VOLUME_STEP_ML) {
      const result = simulate({ ...baseInput, rateMlS, contrastVolumeMl, durationS: PROTOCOL_EVALUATION_DURATION_S });
      const metrics = result.metrics;
      const pressureOk = metrics.contrastPressure.totalPsi <= PRESSURE_LIMIT_PSI + 1e-5;
      const platformS = result.points.filter((point) => point.hu >= huMin).length * (result.points[1]?.tS - result.points[0]?.tS ?? 0);
      const iodineOk = metrics.totalIodineG <= resolvedMaxIodineG + 1e-9;
      const feasible = metrics.peakHu >= huMin && metrics.peakHu <= huMax
        && platformS >= minimumPlatformS - 1e-9 && pressureOk && iodineOk;
      const safetyRank = { low: 0, moderate: 1, high: 2 }[metrics.injectionSafety?.riskLevel] ?? 0;
      candidates.push({ result, feasible, platformS, huMin, huMax, safetyRank, pressureOk });
    }
  }
  const feasible = candidates.filter((candidate) => candidate.feasible);
  // Feasibility is always primary. The explicit objective changes only the
  // deterministic tie order, so both displayed candidates honor identical HU,
  // plateau, pressure, and iodine constraints.
  if (feasible.length) {
    feasible.sort((a, b) => objective === "least_rate"
      ? a.result.input.rateMlS - b.result.input.rateMlS
        || a.result.metrics.totalIodineG - b.result.metrics.totalIodineG
        || a.safetyRank - b.safetyRank
      : a.result.metrics.totalIodineG - b.result.metrics.totalIodineG
        || a.result.input.rateMlS - b.result.input.rateMlS
        || a.safetyRank - b.safetyRank);
    return feasible[0];
  }
  // Preserve a deterministic diagnostic proposal when the requested band is unreachable.
  candidates.sort((a, b) => Math.abs(a.result.metrics.peakHu - resolvedTargetHu) - Math.abs(b.result.metrics.peakHu - resolvedTargetHu)
    || a.safetyRank - b.safetyRank || a.result.metrics.totalIodineG - b.result.metrics.totalIodineG);
  return candidates[0] ?? null;
}
