/*
 * P2 variable-property transport (variable viscosity / density).
 *
 * P1 ran a passive scalar on a fixed-property lumped kernel and reserved the
 * variable-property route behind `assertVariablePropertyAvailable()`. P2 lifts
 * that guard: the mixture viscosity and density are functions of the local
 * contrast concentration, so a high-concentration bolus transports as a more
 * viscous, denser fluid and disperses/attenuates more than the passive baseline.
 *
 * Two coupled effects are modelled deterministically:
 *   1. concentration-dependent mixture viscosity/density (mixing law), and
 *   2. gravitational stratification: a denser contrast layer settles below the
 *      lighter blood layer, producing a liquid–liquid interface (the clinical
 *      "fluid–fluid level" artifact in slow-flow regions such as an aneurysm sac).
 *
 * This is a research lumped model, NOT a CFD multicomponent solve, and NOT
 * clinical decision support. The heavy variable-property CFD solve remains the
 * second compute layer; this is the deterministic, testable P2 implementation.
 */

import { CALIBRATION_STATUS } from "./imaging.mjs";
import { CONTRAST_AGENTS, SALINE_VISCOSITY_MPA_S, SALINE_DENSITY_KG_M3, BLOOD_VISCOSITY_MPA_S, BLOOD_DENSITY_KG_M3, contrastProperties } from "./zero-d.mjs";
import { computeLocalMixing, GEOMETRIES, SPECIES as P1_SPECIES } from "./local-mixing.mjs";

export const MIXTURE_SPECIES = Object.freeze({
  passive: "passive",
  variable_property: "variable_property"
});

/** P2 lifts the P1 guard: variable-property transport is now available. */
export function assertVariablePropertyAvailable() {
  return true;
}

/**
 * Concentration-dependent mixture viscosity. A simple, monotone mixing law
 * between saline/blood and pure contrast: the mixture viscosity rises toward the
 * contrast viscosity as local concentration rises, saturating at the pure-agent
 * value. Illustrative parameterization, not a measured rheology curve.
 */
export function mixtureViscosityMpaS({ concentrationMgMl, agentId = "ultravist_370", temperatureC = 37, referenceConcentrationMgMl = 10 }) {
  const agent = CONTRAST_AGENTS[agentId];
  if (!agent) throw new Error(`Unknown contrast agent: ${agentId}`);
  const props = contrastProperties(agentId, temperatureC);
  const contrastViscosity = props.viscosityMpaS;
  const base = concentrationMgMl <= 0 ? BLOOD_VISCOSITY_MPA_S : BLOOD_VISCOSITY_MPA_S;
  const saturation = Math.min(1, concentrationMgMl / referenceConcentrationMgMl);
  // Blend blood -> contrast viscosity; never below saline (a flushed segment).
  const blended = base + (contrastViscosity - base) * saturation;
  return Math.max(SALINE_VISCOSITY_MPA_S, blended);
}

/** Concentration-dependent mixture density (linear mixing, kg/m^3). */
export function mixtureDensityKgM3({ concentrationMgMl, agentId = "ultravist_370", temperatureC = 37, referenceConcentrationMgMl = 10 }) {
  const props = contrastProperties(agentId, temperatureC);
  const saturation = Math.min(1, concentrationMgMl / referenceConcentrationMgMl);
  return BLOOD_DENSITY_KG_M3 + (props.densityKgM3 - BLOOD_DENSITY_KG_M3) * saturation;
}

/**
 * Gravitational stratification of two layers of different iodine concentration
 * and density across a vertical gap. Returns the interface height and whether
 * the denser (contrast-rich) layer sits below, which is the gravitationally
 * stable configuration that reproduces a liquid–liquid level.
 */
export function gravityStratification({ iodineTopMgMl, iodineBottomMgMl, gapMm, densityTopKgM3, densityBottomKgM3, geometryId = null } = {}) {
  [iodineTopMgMl, iodineBottomMgMl, gapMm, densityTopKgM3, densityBottomKgM3].forEach((v, i) => {
    if (!Number.isFinite(v)) throw new Error(`gravityStratification parameter ${i} must be finite`);
  });
  if (gapMm <= 0) throw new Error("gapMm must be positive.");
  const concentrationDiff = iodineBottomMgMl - iodineTopMgMl;
  const densityDiff = densityBottomKgM3 - densityTopKgM3;
  const totalIodine = iodineTopMgMl + iodineBottomMgMl;
  // A stable configuration is denser fluid below; instability when the density
  // gradient opposes gravity (heavy on top).
  const richLayerBelow = densityDiff > 1e-9 && concentrationDiff > 1e-9;
  const rayleighTaylorStable = densityDiff >= 0;
  const separationIndex = totalIodine > 0 ? concentrationDiff / totalIodine : 0;
  // Interface sits where the denser layer meets the lighter one; a stronger
  // density contrast pulls the interface toward the top of the gap.
  const densityFraction = Math.abs(densityDiff) / Math.max(densityTopKgM3, densityBottomKgM3, 1e-9);
  const interfaceMm = richLayerBelow
    ? gapMm * (0.5 - 0.4 * Math.min(1, densityFraction * 10))
    : gapMm * 0.5;
  return {
    researchOnly: true,
    geometryId,
    interfaceMm: Number(Math.max(0, Math.min(gapMm, interfaceMm)).toFixed(6)),
    richLayerBelow,
    rayleighTaylorStable,
    separationIndex: Number(separationIndex.toFixed(6)),
    concentrationDiffMgMl: concentrationDiff,
    densityDiffKgM3: densityDiff
  };
}

/**
 * Variable-property local transport. For `passive` this is exactly the P1 local
 * mixing kernel (so the P2 differential against the P1 baseline is an identity).
 * For `variable_property` the local mixture viscosity is folded into an extra
 * dispersion/attenuation term: a more viscous bolus spreads further and peaks
 * lower, while never creating mass.
 */
export function variablePropertyTransport({ aif, geometry, species = MIXTURE_SPECIES.variable_property, agentId = "ultravist_370", temperatureC = 37 } = {}) {
  if (!Array.isArray(aif) || aif.length < 2) throw new Error("variablePropertyTransport needs an AIF series of at least two points.");
  const geo = typeof geometry === "string" ? GEOMETRIES[geometry] : geometry;
  if (!geo || !geo.id) throw new Error(`Unknown geometry: ${JSON.stringify(geometry)}`);

  // Passive path delegates to the P1 kernel, guaranteeing baseline identity.
  if (species === MIXTURE_SPECIES.passive) {
    const p1 = computeLocalMixing({ aif, geometry: geo, species: P1_SPECIES.passive });
    return {
      metadata: { ...p1.metadata, stage: "variable_property_transport", species, model: "passive_scalar_lumped_transport" },
      geometry: p1.geometry, species, points: p1.points, metrics: { ...p1.metrics, mixtureViscosityMpaS: aif.map(() => BLOOD_VISCOSITY_MPA_S) }
    };
  }
  if (species !== MIXTURE_SPECIES.variable_property) throw new Error(`Unknown species: ${species}`);

  const dt = aif[1].tS - aif[0].tS;
  if (!(dt > 0)) throw new Error("AIF timestep must be positive.");
  const inlet = aif.map((point) => point.mgIml);

  // Local mixture properties at the inlet concentration of each sample.
  const viscositySeries = inlet.map((c) => mixtureViscosityMpaS({ concentrationMgMl: c, agentId, temperatureC }));
  const densitySeries = inlet.map((c) => mixtureDensityKgM3({ concentrationMgMl: c, agentId, temperatureC }));

  // Extra dispersion scales with how far the local viscosity exceeds blood.
  const viscosityContrast = viscositySeries.map((v) => Math.max(0, v / BLOOD_VISCOSITY_MPA_S - 1));
  const meanContrast = viscosityContrast.reduce((a, b) => a + b, 0) / viscosityContrast.length;
  const effectiveDispersionS = geo.dispersionS * (1 + 0.35 * meanContrast);
  const effectiveAttenuation = geo.attenuation * (1 - 0.08 * Math.min(1, meanContrast));

  // Gaussian kernel with the viscosity-inflated sigma.
  const sigma = Math.max(effectiveDispersionS, 1e-6);
  const half = Math.max(1, Math.round((4 * sigma) / dt));
  const kernel = [];
  for (let i = -half; i <= half; i += 1) { const x = i * dt; kernel.push(Math.exp(-(x * x) / (2 * sigma * sigma))); }
  const sum = kernel.reduce((a, b) => a + b, 0);
  const normalized = kernel.map((k) => k / sum);
  const sampleLinear = (series, index) => {
    if (index <= 0) return series[0];
    if (index >= series.length - 1) return series[series.length - 1];
    const low = Math.floor(index); const frac = index - low;
    return series[low] * (1 - frac) + series[low + 1] * frac;
  };

  const points = aif.map((point, i) => {
    const sourceIndex = i - geo.delayS / dt;
    let convolved = 0;
    for (let k = 0; k < normalized.length; k += 1) convolved += sampleLinear(inlet, sourceIndex + (k - half)) * normalized[k];
    const roiMgMl = effectiveAttenuation * convolved;
    return { tS: point.tS, inletMgMl: point.mgIml, roiMgMl, mixtureViscosityMpaS: viscositySeries[i], mixtureDensityKgM3: densitySeries[i] };
  });

  let roiPeakIndex = 0; let inletPeakIndex = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].roiMgMl > points[roiPeakIndex].roiMgMl) roiPeakIndex = i;
    if (points[i].inletMgMl > points[inletPeakIndex].inletMgMl) inletPeakIndex = i;
  }
  const times = points.map((p) => p.tS);
  const fwhm = (values) => {
    let pi = 0;
    for (let i = 1; i < values.length; i += 1) if (values[i] > values[pi]) pi = i;
    const halfMax = values[pi] / 2;
    if (!(halfMax > 0)) return 0;
    const cross = (from, step) => {
      let i = from;
      while (i + step >= 0 && i + step < values.length) {
        const a = values[i]; const b = values[i + step];
        if (b <= halfMax) { const span = a - b; const frac = span > 0 ? (a - halfMax) / span : 0; return times[i] + step * frac * (times[i + step] - times[i]); }
        i += step;
      }
      return times[i];
    };
    return Math.max(0, cross(pi, 1) - cross(pi, -1));
  };

  return {
    metadata: {
      researchOnly: true, stage: "variable_property_transport", model: "concentration_dependent_lumped_transport",
      species, geometry: { id: geo.id, label: geo.label, kind: geo.kind }, calibrationStatus: CALIBRATION_STATUS
    },
    geometry: geo, species, timestepS: dt, points,
    metrics: {
      inletPeakMgMl: points[inletPeakIndex].inletMgMl, inletPeakTimeS: points[inletPeakIndex].tS,
      roiPeakMgMl: points[roiPeakIndex].roiMgMl, roiPeakTimeS: points[roiPeakIndex].tS,
      peakBroadeningS: points[roiPeakIndex].tS - points[inletPeakIndex].tS,
      fwhmBroadeningS: fwhm(points.map((p) => p.roiMgMl)) - fwhm(points.map((p) => p.inletMgMl)),
      peakAttenuation: points[inletPeakIndex].inletMgMl > 0 ? points[roiPeakIndex].roiMgMl / points[inletPeakIndex].inletMgMl : 0,
      mixtureViscosityMpaS: points.map((p) => p.mixtureViscosityMpaS),
      mixtureDensityKgM3: points.map((p) => p.mixtureDensityKgM3),
      meanViscosityMpaS: viscositySeries.reduce((a, b) => a + b, 0) / viscositySeries.length,
      effectiveDispersionS, effectiveAttenuation
    }
  };
}

export { SALINE_VISCOSITY_MPA_S, SALINE_DENSITY_KG_M3, BLOOD_VISCOSITY_MPA_S, BLOOD_DENSITY_KG_M3 };
