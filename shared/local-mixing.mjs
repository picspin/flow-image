/*
 * P1 local-mixing stage (ideal geometries).
 *
 * Consumes the 0D arterial input function (AIF) as a time-varying inlet
 * boundary and computes the local ROI concentration curve, then hands it to the
 * conditioned virtual-HU conversion. This is a deterministic, passive-scalar
 * local-mixing model on parameterized ideal geometries — NOT a CFD solve, and
 * NOT clinical decision support.
 *
 * Scope (design doc P1):
 *   - ideal geometry library: straight tube, bifurcation, stenosis 50%/75%, aneurysm;
 *   - convection-diffusion passive-scalar transport (here: a lumped, deterministic
 *     transport kernel per geometry that delays and disperses the AIF);
 *   - ROI volume-averaged concentration sampling -> TEC.
 *
 * Out of scope for P1 (do NOT add here): pulsatile flow, patient-specific STL,
 * variable-property transport, and any surrogate model. FNO vs GNN is still
 * undecided; the surrogate seam below is a reserved no-op.
 */

import { CALIBRATION_STATUS, concentrationToHu, getImagingCondition } from "./imaging.mjs";

/** Species selector. Variable-property transport is reserved for P2. */
export const SPECIES = Object.freeze({
  passive: "passive",
  variable_property: "variable_property"
});

/**
 * Ideal geometry library. `delayS` is a transport delay and `dispersionS` a
 * Gaussian dispersion sigma; `attenuation` and `stenosis` describe the effect
 * of the geometry on the sampled ROI curve. Parameterized, not meshed.
 */
export const GEOMETRIES = Object.freeze({
  straight: {
    id: "straight", label: "Straight tube", kind: "straight",
    delayS: 0.0, dispersionS: 0.10, attenuation: 1.00, stenosisFraction: 0
  },
  bifurcation: {
    id: "bifurcation", label: "Bifurcation", kind: "bifurcation",
    delayS: 0.15, dispersionS: 0.35, attenuation: 0.94, stenosisFraction: 0
  },
  stenosis_30_49: {
    id: "stenosis_30_49", label: "Stenosis 30–49%", kind: "stenosis", stenosisPercent: 40,
    delayS: 0.18, dispersionS: 0.45, attenuation: 0.91, stenosisFraction: 0.40
  },
  stenosis_50_69: {
    id: "stenosis_50_69", label: "Stenosis 50–69%", kind: "stenosis", stenosisPercent: 60,
    delayS: 0.42, dispersionS: 0.95, attenuation: 0.77, stenosisFraction: 0.60
  },
  stenosis_70_99: {
    id: "stenosis_70_99", label: "Stenosis 70–99%", kind: "stenosis", stenosisPercent: 80,
    delayS: 0.88, dispersionS: 1.75, attenuation: 0.58, stenosisFraction: 0.80
  },
  // Compatibility aliases preserve P1/P2 baseline fixtures. P6 UI and reports
  // expose the three clinical severity intervals above.
  stenosis_50: {
    id: "stenosis_50", label: "Stenosis 50%", kind: "stenosis", stenosisPercent: 50,
    delayS: 0.35, dispersionS: 0.90, attenuation: 0.82, stenosisFraction: 0.5
  },
  stenosis_75: {
    id: "stenosis_75", label: "Stenosis 75%", kind: "stenosis", stenosisPercent: 75,
    delayS: 0.65, dispersionS: 1.60, attenuation: 0.66, stenosisFraction: 0.75
  },
  aneurysm: {
    id: "aneurysm", label: "Aneurysm", kind: "aneurysm",
    delayS: 0.55, dispersionS: 1.30, attenuation: 0.80, stenosisFraction: 0
  }
});

function getGeometry(geometryInput) {
  const geometry = typeof geometryInput === "string" ? GEOMETRIES[geometryInput] : geometryInput;
  if (!geometry || !geometry.id) throw new Error(`Unknown ideal geometry: ${JSON.stringify(geometryInput)}`);
  return geometry;
}

/** Guard so the variable-property route cannot be silently approximated. */
export function assertVariablePropertyAvailable() {
  throw new Error(
    "Variable-property (viscosity/density) transport is reserved for P2 and is not implemented in P1; " +
    "refusing to run rather than silently approximating it with the passive-scalar model."
  );
}

/**
 * Reserved surrogate seam. FNO vs GNN is undecided, so nothing is implemented
 * here: the coupling stays deterministic and this object only records the open
 * decision and the input/output contract a future surrogate must honor.
 */
export function createSurrogateSeam() {
  return Object.freeze({
    route: "undecided",
    candidates: Object.freeze(["FNO", "GNN"]),
    implemented: false,
    contract: Object.freeze({
      input: "same as computeLocalMixing (aif, geometry, species)",
      output: "same shape as computeLocalMixing().points",
      note: "Do not implement either route until the P3 decision is made."
    })
  });
}

function gaussianKernel(sigmaS, timestepS, radius = 4) {
  const sigma = Math.max(sigmaS, 1e-6);
  const half = Math.max(1, Math.round((radius * sigma) / timestepS));
  const kernel = [];
  for (let i = -half; i <= half; i += 1) {
    const x = i * timestepS;
    kernel.push(Math.exp(-(x * x) / (2 * sigma * sigma)));
  }
  const sum = kernel.reduce((acc, value) => acc + value, 0);
  return kernel.map((value) => value / sum);
}

function sampleLinear(series, index) {
  if (index <= 0) return series[0];
  if (index >= series.length - 1) return series[series.length - 1];
  const low = Math.floor(index);
  const frac = index - low;
  return series[low] * (1 - frac) + series[low + 1] * frac;
}

/**
 * Full width at half maximum of a curve, by linear interpolation on each side
 * of the peak. This is the robust "peak broadening" measure: unlike the peak
 * *time*, the width always grows under dispersion even when a sharp falling
 * edge (e.g. the CTPA curve at end of injection) pulls the apparent peak earlier.
 */
function fwhmS(values, times) {
  let peakIndex = 0;
  for (let i = 1; i < values.length; i += 1) if (values[i] > values[peakIndex]) peakIndex = i;
  const half = values[peakIndex] / 2;
  if (!(half > 0)) return 0;
  const cross = (from, step) => {
    let i = from;
    while (i + step >= 0 && i + step < values.length) {
      const a = values[i];
      const b = values[i + step];
      if (b <= half) {
        const span = a - b;
        const frac = span > 0 ? (a - half) / span : 0;
        return times[i] + step * frac * (times[i + step] - times[i]);
      }
      i += step;
    }
    return times[i];
  };
  const left = cross(peakIndex, -1);
  const right = cross(peakIndex, 1);
  return Math.max(0, right - left);
}

/**
 * Compute the local ROI concentration curve from an AIF.
 * Deterministic: same input -> same output, no randomness, no surrogate.
 */
export function computeLocalMixing({ aif, geometry, species = SPECIES.passive, timestepS = null } = {}) {
  if (!Array.isArray(aif) || aif.length < 2) throw new Error("computeLocalMixing needs an AIF series of at least two points.");
  if (species === SPECIES.variable_property) assertVariablePropertyAvailable();
  if (species !== SPECIES.passive) throw new Error(`Unknown species: ${species}`);

  const geo = getGeometry(geometry);
  const dt = timestepS ?? (aif[1].tS - aif[0].tS);
  if (!(dt > 0)) throw new Error("AIF timestep must be positive.");
  const inlet = aif.map((point) => point.mgIml);
  const kernel = gaussianKernel(geo.dispersionS, dt);
  const half = (kernel.length - 1) / 2;

  const points = aif.map((point, i) => {
    const sourceIndex = i - geo.delayS / dt;
    let convolved = 0;
    for (let k = 0; k < kernel.length; k += 1) convolved += sampleLinear(inlet, sourceIndex + (k - half)) * kernel[k];
    const roiMgMl = geo.attenuation * convolved;
    return { tS: point.tS, inletMgMl: point.mgIml, roiMgMl };
  });

  let roiPeakIndex = 0;
  let inletPeakIndex = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].roiMgMl > points[roiPeakIndex].roiMgMl) roiPeakIndex = i;
    if (points[i].inletMgMl > points[inletPeakIndex].inletMgMl) inletPeakIndex = i;
  }

  const times = points.map((point) => point.tS);
  const inletFwhmS = fwhmS(points.map((point) => point.inletMgMl), times);
  const roiFwhmS = fwhmS(points.map((point) => point.roiMgMl), times);

  return {
    metadata: {
      researchOnly: true, stage: "local_mixing_ideal_geometry", model: "passive_scalar_lumped_transport",
      species, geometry: { id: geo.id, label: geo.label, kind: geo.kind },
      surrogateSeam: createSurrogateSeam()
    },
    geometry: geo, species, timestepS: dt, points,
    metrics: {
      inletPeakMgMl: points[inletPeakIndex].inletMgMl, inletPeakTimeS: points[inletPeakIndex].tS,
      roiPeakMgMl: points[roiPeakIndex].roiMgMl, roiPeakTimeS: points[roiPeakIndex].tS,
      peakBroadeningS: points[roiPeakIndex].tS - points[inletPeakIndex].tS,
      inletFwhmS, roiFwhmS, fwhmBroadeningS: roiFwhmS - inletFwhmS,
      peakAttenuation: points[inletPeakIndex].inletMgMl > 0 ? points[roiPeakIndex].roiMgMl / points[inletPeakIndex].inletMgMl : 0
    }
  };
}

/**
 * End-to-end P1 chain: AIF -> local mixing -> conditioned virtual HU.
 * Returns the ROI concentration curve plus one HU curve per requested condition.
 */
export function localMixingToHu({ aif, geometry, species = SPECIES.passive, conditionIds, attenuation = 1 }) {
  const mixing = computeLocalMixing({ aif, geometry, species });
  const conditionCurves = conditionIds.map((imagingId) => {
    const imaging = getImagingCondition(imagingId);
    const curve = mixing.points.map((point) => {
      const hu = concentrationToHu(point.roiMgMl, imaging, { attenuation });
      return { tS: point.tS, roiMgMl: point.roiMgMl, hu };
    });
    let peakIndex = 0;
    for (let i = 1; i < curve.length; i += 1) if (curve[i].hu > curve[peakIndex].hu) peakIndex = i;
    return {
      imagingId, label: imaging.label, calibrationStatus: CALIBRATION_STATUS,
      curve, peakHu: curve[peakIndex].hu, peakTimeS: curve[peakIndex].tS
    };
  });
  return { metadata: mixing.metadata, mixing, conditionCurves };
}
