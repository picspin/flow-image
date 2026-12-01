/*
 * P2 FDA-nozzle-style public-benchmark anchor.
 *
 * The design doc names the FDA nozzle benchmark as the external credibility
 * anchor for 3D solver settings. The full 3D CFD comparison is the containerized
 * second layer; this module provides the deterministic 0D/analytic anchor: a
 * convergent–divergent contraction whose pressure drop and jet length are
 * compared against a documented public reference range.
 *
 * The reference range below is an ILLUSTRATIVE PLACEHOLDER band, not a digitized
 * FDA benchmark table. It exists so the anchor wiring (compute -> compare ->
 * verdict) is testable now; replacing it with the digitized benchmark is a data
 * swap, not a rewrite.
 */

import { triangleArea } from "./stl-io.mjs";

export const FDA_NOZZLE_REFERENCE = Object.freeze({
  id: "fda_nozzle_public_benchmark",
  source: "public_benchmark",
  // Illustrative order-of-magnitude band for the contraction pressure drop (psi)
  // at the reference flow (throat ~2 m/s, dynamic pressure ~0.3 psi). Replace with
  // the digitized FDA benchmark before external use.
  referenceRange: Object.freeze({ low: 0.1, high: 1.5, metric: "pressureDropPsi" }),
  throatDiameterMm: 4,
  inletDiameterMm: 12,
  referenceFlowMlS: 25,
  note: "Illustrative order-of-magnitude reference band; the digitized FDA nozzle benchmark must replace it before any external claim."
});

const PSI_PER_PA = 1 / 6894.757293168;

/** Analytic contraction pressure drop: (1 + K) * rho v_throat^2 / 2, in psi. */
export function contractionPressureDropPsi({ inletDiameterMm, throatDiameterMm, flowMlS, densityKgM3, lossCoefficient = 0.2 }) {
  const throatRadiusM = throatDiameterMm / 2000;
  const throatAreaM2 = Math.PI * throatRadiusM ** 2;
  const velocity = (flowMlS * 1e-6) / throatAreaM2;
  return (1 + lossCoefficient) * (densityKgM3 * velocity ** 2 / 2) * PSI_PER_PA;
}

/** Reynolds-based jet length estimate (potential-core length ~ 6 * D * f(Re)). */
export function jetLengthEstimate({ throatDiameterMm, flowMlS, densityKgM3, viscosityMpaS }) {
  const throatRadiusM = throatDiameterMm / 2000;
  const throatAreaM2 = Math.PI * throatRadiusM ** 2;
  const velocity = (flowMlS * 1e-6) / throatAreaM2;
  const diameterM = throatDiameterMm / 1000;
  const re = (densityKgM3 * velocity * diameterM) / (viscosityMpaS / 1000);
  const core = 6 * throatDiameterMm * Math.min(1, Math.log10(Math.max(10, re)) / 3);
  return Number(core.toFixed(6));
}

/** Compare the model's nozzle behaviour against the public reference range. */
export function nozzleAnchorReport({ mesh = null, flowMlS = FDA_NOZZLE_REFERENCE.referenceFlowMlS, densityKgM3 = 1060, viscosityMpaS = 3.5, lossCoefficient = 0.2 } = {}) {
  const pressureDropPsi = contractionPressureDropPsi({
    inletDiameterMm: FDA_NOZZLE_REFERENCE.inletDiameterMm,
    throatDiameterMm: FDA_NOZZLE_REFERENCE.throatDiameterMm,
    flowMlS, densityKgM3, lossCoefficient
  });
  const jetLengthMm = jetLengthEstimate({ throatDiameterMm: FDA_NOZZLE_REFERENCE.throatDiameterMm, flowMlS, densityKgM3, viscosityMpaS });
  const within = pressureDropPsi >= FDA_NOZZLE_REFERENCE.referenceRange.low && pressureDropPsi <= FDA_NOZZLE_REFERENCE.referenceRange.high;
  return {
    anchor: "fda_nozzle_public_benchmark",
    source: FDA_NOZZLE_REFERENCE.source,
    flowMlS, pressureDropPsi: Number(pressureDropPsi.toFixed(6)), jetLengthMm,
    referenceRange: FDA_NOZZLE_REFERENCE.referenceRange,
    referenceVerdict: within ? "within" : "outside",
    triangleCount: mesh ? mesh.faces.length : 0,
    note: "0D/analytic anchor only; the containerized 3D CFD nozzle comparison is the second compute layer."
  };
}

export { triangleArea };
