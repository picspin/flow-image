// Build-tool adapter seam. Bundle this import unchanged for the Mini Program.
// The Web build imports exactly the same module.
import { createDefaultInput, simulate } from "../../../shared/zero-d.mjs";

export function runPreview() {
  const result = simulate(createDefaultInput());
  return {
    scenario: result.metadata.evaluation.label,
    peakHu: Math.round(result.metrics.peakHu),
    peakTimeS: Number(result.metrics.peakTimeS.toFixed(1)),
    researchOnly: result.metadata.researchOnly
  };
}
