/*
 * P7 home-sidebar metric registry.
 *
 * The home card's right sidebar used to carry eight computed metrics. This round
 * surfaces two more that already exist elsewhere in the engine — the SNR from the
 * image-quality module and the injection-safety indicator from the L1 pressure
 * path — for ten total. Nothing new is computed here; this module only names,
 * orders, and labels the metrics so the page and the evidence export agree.
 */

export const HOME_METRIC_VERSION = "home-metrics-v1";

/** The ten sidebar metrics, in render order. */
export const HOME_METRIC_IDS = Object.freeze([
  "roiPeak", "timeToPeak", "targetWindow", "totalIodine", "effectiveRate",
  "systemPressure", "cnrProxy", "snr", "injectionSafety", "coCbv"
]);

const round = (value, digits) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

/**
 * Build the ten sidebar metrics from a simulation result and (optionally) the
 * image-quality assessment. A metric whose input is absent reports a null value
 * rather than a fabricated number.
 */
export function homeMetrics({ result, imageQuality = null } = {}) {
  if (!result?.metrics) throw new Error("home metrics require a simulation result");
  const m = result.metrics;
  const pressure = m.contrastPressure;
  const safety = m.injectionSafety ?? null;
  const pressureTone = pressure.totalPsi >= 299.9 ? "warning" : "good";
  const cnrTone = m.cnrSatisfiesSoftConstraint ? "good" : "warning";
  const safetyTone = safety ? (safety.riskLevel === "low" ? "good" : "warning") : "";
  return Object.freeze([
    { id: "roiPeak", labelKey: "metric.roiPeak", value: round(m.peakHu, 1), unit: "HU", tone: m.peakHu >= m.targetHu ? "good" : "warning" },
    { id: "timeToPeak", labelKey: "metric.timeToPeak", value: round(m.peakTimeS, 1), unit: "s", tone: "" },
    { id: "targetWindow", labelKey: "metric.targetWindow", value: round(m.timeAboveTargetS, 1), unit: "s", tone: "" },
    { id: "totalIodine", labelKey: "metric.totalIodine", value: round(m.totalIodineG, 1), unit: "gI", tone: "" },
    { id: "effectiveRate", labelKey: "metric.effectiveRate", value: round(m.effectiveContrastRateMlS, 2), unit: "mL/s", tone: "" },
    { id: "systemPressure", labelKey: "metric.systemPressure", value: round(pressure.totalPsi, 1), unit: "psi", tone: pressureTone },
    { id: "cnrProxy", labelKey: "metric.cnrProxy", value: round(m.cnrProxyAtPeak, 1), unit: "", tone: cnrTone },
    { id: "snr", labelKey: "metric.snr", value: imageQuality ? imageQuality.cnr : null, unit: "", tone: imageQuality ? (imageQuality.cnrPass ? "good" : "warning") : "" },
    { id: "injectionSafety", labelKey: "metric.injectionSafety", value: safety?.riskLevel ?? null, unit: "", tone: safetyTone, advisory: true, isDiagnosis: false },
    { id: "coCbv", labelKey: "metric.coCbv", value: round(result.coLMin, 1), unit: "L/min", tone: "" }
  ]);
}
