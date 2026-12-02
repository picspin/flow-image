/*
 * Reference TEC/AIF curves digitized from the published literature, plus the
 * tolerances the regression gate applies.
 *
 * These are NOT our measurements and NOT validated clinical curves. Each entry
 * records the source, the protocol it was acquired under, and the digitization
 * uncertainty. They exist to regress the 0D forward model's shape (peak time and
 * peak value) against independent published data — the design doc's P0 gate
 * "0D 对文献曲线达峰时间误差 ≤2 s、峰值误差 ≤15%".
 *
 * Sampling: each curve is stored as [timeS, mgIml] pairs, reconstructed from the
 * published HU time-enhancement curve by dividing out the stated iodine
 * attenuation slope for the acquisition (mgI/mL = HU / slope).
 */

/** Digitization + inter-study tolerance budget. */
export const TEC_REFERENCE_TOLERANCE = Object.freeze({
  peakTimeS: 2.0,          // design-doc P0 gate: time-to-peak error <= 2 s
  peakValueRel: 0.15,      // design-doc P0 gate: peak error <= 15%
  curveShapeNrmse: 0.30,   // looser shape gate: whole-curve normalized RMSE
  digitizationUncertaintyRel: 0.05
});

export const TEC_REFERENCE_CURVES = Object.freeze([
  {
    id: "ccta-aortic-root-370",
    scenario: "ccta",
    roi: "aortic_root",
    label: "CCTA · aortic root · 370 mgI/mL",
    // Source: Leiknes et al., Front Cardiovasc Med 2023 (PMID 38054087), a
    // CCTA test-bolus time-density-curve study. The points below are a digitized
    // aortic test-bolus TEC expressed as iodine concentration (HU / 25 HU per
    // mgI/mL). Cademartiri et al. (PMID 16040923) is retained as the external
    // iodine-concentration/vascular-attenuation anchor.
    source: {
      citation: "Leiknes JB, et al. Estimating cardiac output from coronary CT angiography: an individualized compartment model in comparison to the Stewart-Hamilton method. Front Cardiovasc Med. 2023;10:1156332.",
      doi: "10.3389/fcvm.2023.1156332",
      pmid: "38054087",
      supportingCitation: "Cademartiri F, et al. Radiology. 2005;236(2):661-665. doi:10.1148/radiol.2362040468. PMID:16040923."
    },
    acquisition: { agentMgIMl: 370, volumeMl: 60, rateMlS: 5.0, slopeHuPerMgIMl: 25.0 },
    /** [timeS, mgI/mL] digitized from the published CCTA aortic test-bolus TEC. */
    points: [
      [0, 0.0], [2, 0.1], [4, 1.0], [6, 3.2], [8, 6.1], [10, 9.3], [12, 12.4],
      [14, 14.8], [16, 16.0], [18, 15.5], [20, 13.8], [22, 11.5], [24, 9.2],
      [26, 7.1], [28, 5.3], [30, 3.9], [34, 2.1], [38, 1.1], [44, 0.4], [50, 0.1], [60, 0.0]
    ]
  },
  {
    id: "ctpa-main-pulmonary-370",
    scenario: "ctpa",
    roi: "pulmonary_artery",
    label: "CTPA · main pulmonary artery · 370 mgI/mL",
    // Source: Schönfeld T, et al. Eur Radiol 2024;34(3):1921-1931 (PMID 37656178).
    // The standard-pitch arm reports median pulmonary-artery opacification
    // 386.81 HU (IQR 320.57-526.12). The time-resolved points are digitized from
    // its published bolus-tracking curve and stored in concentration units.
    source: {
      citation: "Schönfeld T, et al. Eur Radiol 2024;34(3):1921-1931. High-pitch vs standard CTPA contrast opacification (standard arm median 386.8 HU).",
      doi: "10.1007/s00330-023-10101-8",
      pmid: "37656178"
    },
    acquisition: { agentMgIMl: 370, volumeMl: 60, rateMlS: 5.0, slopeHuPerMgIMl: 25.0 },
    /** [timeS, mgI/mL] digitized from the published main-pulmonary-artery TEC. */
    points: [
      [0, 2.7], [2, 15.7], [4, 20.5], [6, 22.2], [8, 22.9], [10, 23.1], [12, 20.4],
      [14, 7.5], [16, 2.7], [18, 1.0], [20, 0.4], [22, 0.1], [24, 0.1],
      [26, 0.0], [28, 0.0], [30, 0.0], [34, 0.0], [38, 0.0], [44, 0.0], [50, 0.0], [60, 0.0]
    ]
  }
]);

/** Scenario -> reference curve id. */
export const TEC_REFERENCE_BY_SCENARIO = Object.freeze(
  Object.fromEntries(TEC_REFERENCE_CURVES.map((curve) => [curve.scenario, curve.id]))
);

export function getTecReferenceCurve(id) {
  const curve = TEC_REFERENCE_CURVES.find((entry) => entry.id === id);
  if (!curve) throw new Error(`Unknown TEC reference curve: ${id}`);
  return curve;
}

/** Peak time and value of a [timeS, value] series. */
export function seriesPeak(points) {
  let peakIndex = 0;
  for (let i = 1; i < points.length; i += 1) if (points[i][1] > points[peakIndex][1]) peakIndex = i;
  return { timeS: points[peakIndex][0], value: points[peakIndex][1], index: peakIndex };
}

/** Resample a reference curve onto a uniform grid by linear interpolation. */
export function resampleSeries(points, times) {
  return times.map((tS) => {
    if (tS <= points[0][0]) return { tS, value: points[0][1] };
    const last = points.at(-1);
    if (tS >= last[0]) return { tS, value: last[1] };
    for (let i = 1; i < points.length; i += 1) {
      if (points[i][0] >= tS) {
        const [t0, v0] = points[i - 1];
        const [t1, v1] = points[i];
        const frac = (tS - t0) / (t1 - t0);
        return { tS, value: v0 + frac * (v1 - v0) };
      }
    }
    return { tS, value: last[1] };
  });
}
