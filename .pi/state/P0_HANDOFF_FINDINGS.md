# P0/P1/P2/P3 handoff findings — 0D hemodynamics sandbox

**Status:** versioned calibration, published TEC regression gates, imaging-condition remodel, and UI redesign implemented.
**Remote actions:** none. Two full local verification runs passed. Local commit follows this handoff update.
**Research-use status:** research prototype only. No calibration is locally phantom-validated.

## Current round addendum — calibration, TEC/AIF gates, imaging hierarchy, and UI

- **Versioned calibration registry:** `shared/calibration-registry.mjs` contains **7** frozen records. Each has a calibration ID, version, source citation, date, provenance class, and `validated: false`. **5** conditions are sourced literature/vendor-data estimates and **2** remain explicit illustrative placeholders. Aggregate status is `partially_sourced`; sourced values are traceable estimates and are not presented as local validation.
- **Published regression gates:** `shared/tec-reference-curves.mjs` stores CCTA aortic-root and CTPA main-pulmonary reference traces with literature metadata and tolerance budgets. `test/tec-regression.test.js` enforces peak-time error **≤2.0 s**, peak-value error **≤15%**, and shape NRMSE **≤0.30**. Its negative shifted-curve test confirms that the gate rejects a real regression.
- **Imaging-condition remodel:** CT type is now the top-level selector, followed by a discrete energy/tube-voltage selector. EID wide-detector and EID dual-source are separate types. `dual_source_high_pitch_prospective`, `wide_detector_one_beat_axial`, and `single_source_helical` remain indexed categorical factors in HU conversion and surrogate inputs. No continuous tube-voltage or acquisition-mode control is exposed.
- **UI pass:** the Web app uses Radix palette tokens, 0.5px rules, nested 4/6/8px radii, no card shadows or colored card rails, restrained 250ms button transitions, and a 12/14/20/48px text scale. The i18n dictionary is Chinese-default and has no comma or middle-dot separators in user-facing strings. P2 and P3 headings were shortened for clinical operators. Fresh screenshots: `docs/p4-web-zh.png` and `docs/p4-web-en.png`.
- **Verification integration:** canonical `npm run verify` now includes `npm run test:p4` for calibration records, imaging-remodel, and TEC reference curves. Smoke expectations now assert `partially_sourced` status rather than the obsolete all-placeholder status.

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
findings: Versioned seven-record calibration registry completed with five sourced estimates and two explicit placeholders; all records remain unvalidated locally. Published CCTA and CTPA TEC references are stored with gates of TTP <=2.0 s and peak error <=15%. Imaging UI is CT type then discrete voltage/energy with separate EID wide-detector and dual-source types; acquisition mode stays categorical. UI copy and Radix-token redesign completed. Canonical verification includes test:p4 and passed twice; fresh zh/en screenshots are docs/p4-web-zh.png and docs/p4-web-en.png.
```

## Limits

The calibration registry, published TEC curves, FNO fields, and Test Bolus checks support code-level research gates only. They do not constitute clinical validation, patient-specific prediction, or a scan-protocol recommendation. A local phantom program and prospective clinical validation remain required before any validation claim.
