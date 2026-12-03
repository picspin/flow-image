# P0/P1/P2/P3 handoff findings — 0D hemodynamics sandbox

**Status:** versioned per-CT-type/per-energy calibration, published TEC regression gates, imaging-condition remodel, and UI redesign implemented.
**Remote actions:** none. Two full local verification runs passed after the updated headless and screenshot gates. Local commit follows this handoff update.
**Research-use status:** research prototype only. No calibration is locally phantom-validated.

## Current round addendum — calibration, TEC/AIF gates, imaging hierarchy, and UI

- **Versioned calibration registry:** `shared/calibration-registry.mjs` contains **58** frozen records — one per `(CT type × energy step)`. Each has a calibration ID, version, source citation, date, provenance class, and `validated: false`. **5** conditions are sourced literature/vendor-data estimates and **53** remain explicit illustrative placeholders, including every PCCT-CdZnTe combination. Aggregate status is `partially_sourced`; sourced values are traceable estimates and are not presented as local validation.
- **Published regression gates:** `shared/tec-reference-curves.mjs` stores CCTA aortic-root and CTPA main-pulmonary reference traces with literature metadata and tolerance budgets. `test/tec-regression.test.js` enforces peak-time error **≤2.0 s**, peak-value error **≤15%**, and shape NRMSE **≤0.30**. Its negative shifted-curve test confirms that the gate rejects a real regression.
- **Imaging-condition remodel:** CT type is the top-level selector, followed by an independent discrete-step energy slider. EID wide-detector and EID dual-source remain separate types; PCCT-CdTe, PCCT-CdZnTe, and PCCT deep-silicon are separate detector-material types. EID maps five slider stops to **70/80/100/120/140 kVp**; PCCT maps 16 stops to **40–190 keV** in 10-keV steps. `dual_source_high_pitch_prospective`, `wide_detector_one_beat_axial`, and `single_source_helical` remain categorical factors in HU conversion and surrogate inputs.
- **UI pass:** the Web app uses Radix palette tokens, 0.5px rules, nested 4/6/8px radii, no card shadows or colored card rails, restrained 250ms button transitions, and a 12/14/20/48px text scale. The i18n dictionary is Chinese-default and has no comma or middle-dot separators in user-facing strings. P2 and P3 headings were shortened for clinical operators. Fresh screenshots: `docs/p4-web-zh.png` and `docs/p4-web-en.png`.
- **Verification integration:** canonical `npm run verify` includes `npm run test:p4` for calibration records, imaging-remodel, and TEC reference curves. The headless gate now covers the independent energy slider and fifth CT type. Smoke expectations assert `partially_sourced` status rather than the obsolete all-placeholder status.

## Existing P3 metrics retained

- 0D surrogate held-out peak error: **4.97% max** and **1.08% mean**.
- Inference: approximately **0.003 ms**, below the **100 ms** gate.
- Inverse standard set: **100%** hit rate within **≤20** rounds with **19.4%** iodine saving.
- Test Bolus calibrated peak-time error: **0.00 s** vs **0.50 s** uncalibrated.
- Field surrogate: FNO max field error **0.023–0.064**; residual U-Net reduces it to **0.006–0.017**.

## Handoff fence

```handoff
target: w1:p1
topic: hemo-p4
findings: Versioned 58-record calibration registry completed with five sourced estimates and 53 explicit placeholders; all records remain unvalidated locally. PCCT-CdZnTe is its own fifth CT type and all its records remain placeholders. Published CCTA and CTPA TEC references are stored with gates of TTP <=2.0 s and peak error <=15%. Imaging UI is CT type plus an independent discrete-step energy slider: EID 70/80/100/120/140 kVp and PCCT 40–190 keV in 10-keV steps; acquisition mode stays categorical. UI copy and Radix-token redesign completed. Canonical verification includes test:p4 and passed twice; fresh zh/en screenshots are docs/p4-web-zh.png and docs/p4-web-en.png.
```

## Limits

The calibration registry, published TEC curves, FNO fields, and Test Bolus checks support code-level research gates only. They do not constitute clinical validation, patient-specific prediction, or a scan-protocol recommendation. A local phantom program and prospective clinical validation remain required before any validation claim.
