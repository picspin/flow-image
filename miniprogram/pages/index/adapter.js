// Build-tool adapter seam. Bundle these imports unchanged for the Mini Program.
// The Web build imports exactly the same engine and dictionary.
import { createDefaultInput, simulate } from "../../../shared/zero-d.mjs";
import { DEFAULT_LOCALE, createTranslator, isLocale } from "../../../shared/i18n.mjs";

export function runPreview(locale = DEFAULT_LOCALE) {
  const activeLocale = isLocale(locale) ? locale : DEFAULT_LOCALE;
  const t = createTranslator(activeLocale);
  const result = simulate(createDefaultInput());
  return {
    locale: activeLocale,
    flag: t("mp.flag"),
    title: t("mp.title"),
    copy: t("mp.copy"),
    scenario: result.metadata.evaluation.label,
    peak: Math.round(result.metrics.peakHu),
    time: Number(result.metrics.peakTimeS.toFixed(1)),
    previewPeak: t("mp.previewPeak", { peak: Math.round(result.metrics.peakHu), time: Number(result.metrics.peakTimeS.toFixed(1)) }),
    researchOnly: result.metadata.researchOnly
  };
}
