# P0 verification framework

## Versioned calibration, published TEC gates, imaging remodel, and UI pass

This round added three red-first suites before implementation: `test/calibration-records.test.js`, `test/imaging-remodel.test.js`, and `test/tec-regression.test.js`. They initially failed for the absent registry and missing remodel APIs; the first published CTPA curve representation also failed the peak and shape checks. The implementation now creates **58** frozen calibration records under `shared/calibration-registry.mjs` — one per CT-type/energy pair. Five source-backed literature/vendor-data estimates are curated; **53** unsourced combinations are explicit illustrative placeholders, including all PCCT-CdZnTe combinations. Every record carries an ID, version, source citation, and date; every record has `validated: false`.

`shared/tec-reference-curves.mjs` archives one CCTA and one CTPA published bolus curve with citations and digitization uncertainty. `test:p4` enforces the design P0 limits: peak time ≤2.0 s and peak value error ≤15%, with a curve-shape NRMSE budget of 0.30. Negative shifted-curve checks prove the gate fails when it should.

The imaging model exposes CT type before an independent discrete-step slider. The EID ladder is 70/80/100/120/140 kVp; the PCCT virtual-monoenergetic ladder is 40–190 keV in 10-keV increments. `eid_wide_detector` and `eid_dual_source` are distinct CT types; `pcct_cdte`, `pcct_cdznte`, and `pcct_deep_silicon` remain separate detector-material types. The slider stores ladder indexes rather than claiming a continuous physical scale, and acquisition mode remains a named categorical HU/surrogate factor. The UI was revised with Radix color tokens, 0.5px rules, restrained radii, no card shadows, reduced copy, and no comma or middle-dot separators in locale strings. Fresh screenshots: `docs/p4-web-zh.png` and `docs/p4-web-en.png`.


## Gate isolation

The checks are deliberately separated so a UI failure cannot disguise a physics failure:

| Gate | Command | Scope |
|---|---|---|
| Unit / anchors | `npm test` | pinned pressure anchors, catalog blanks, data contracts |
| Property | `npm run test:property` | fourth-power scaling, pressure ceiling, nonnegative state |
| Differential | `npm run test:differential` | generic clamp vs closed-form laminar clamp; saline turbulent branch |
| i18n dictionary | `npm run test:i18n` | locale completeness, missing-key gate, interpolation |
| P1 imaging/coupling | `npm run test:p1` | virtual-HU contract, local-mixing + surrogate seam, differential vs 0D-only, transport properties |
| P2 cleaning/variable-property/pulsatile | `npm run test:p2` | mesh-quality receipt (contract C), STL cleaning pipeline, dirty-STL regression, variable-property transport, stratification, pulsatile differential, nozzle anchor, BodyDonor contract, P2 pipeline |
| P3 surrogate/inverse/calibration | `npm run test:p3` | 0D regression surrogate (TEC peak ≤10%, inference <100 ms), inverse optimization (inner search + outer 0D recheck), Test Bolus calibration, FNO + residual U-Net 3D field surrogate, discrete OEM acquisition protocols, P3 pipeline |
| Calibration, imaging, published TEC | `npm run test:p4` | versioned source/date records, explicit placeholders, CT type → discrete energy hierarchy, split EID types, categorical acquisition modes, CCTA/CTPA TEC reference gates |
| Headless render | `npm run test:headless` | real Chrome: locale toggle switches UI to English and back (incl. the P1, P2, and P3 panels) |
| End-to-end smoke | `npm run smoke` | CCTA and CTPA curve generation + pressure gate + P1 chain + cross-vendor demo + case library + P2 chain + P3 chain |
| Full local gate | `npm run verify` | all above in sequence |

## Verify-loop record

1. **Red:** `test/zero-d.test.js` was added before the engine module. Its import failed because `shared/zero-d.mjs` did not exist.
2. **Green:** Implemented the common 0D module, then made the pressure anchor, catalog blank-preservation, four-compartment, data-contract, and calibration-guard tests pass.
3. **Strengthen:** Added property and differential suites, then the two-scenario end-to-end smoke gate.
4. **Red (i18n):** `test/i18n.test.js` was added before `shared/i18n.mjs`; it failed with `ERR_MODULE_NOT_FOUND`.
5. **Green (i18n):** Added the shared bilingual dictionary and wired every web string through it; the dictionary suite then passed. During this step the missing-key gate itself caught two real gaps: a `phase.saline` key the test referenced before it existed, and a stale `outputs.legendRoiFallback` key removed once the ROI legend became dynamic.
6. **Strengthen (i18n):** Added `test/headless.test.js`, which drives a real headless Chrome over CDP and asserts the toggle round trip.

## P1 verify-loop record

1. **Red:** `test/p1-imaging.test.js` was added before `shared/imaging.mjs` and `shared/local-mixing.mjs` existed, so it failed with `ERR_MODULE_NOT_FOUND`. It pins the P1 virtual-HU and local-mixing contract.
2. **Green:** Implemented `shared/imaging.mjs` (conditioned virtual HU), `shared/local-mixing.mjs` (0D→3D local mixing on ideal geometries), `shared/cross-vendor-demo.mjs` (one curve → four HU curves + case library), and refactored `shared/zero-d.mjs` to import the imaging registry. The P0 baseline numbers were confirmed byte-identical after the refactor (**513.3026 / 741.0932 / 834.1167** HU unchanged).
3. **Strengthen:** Added `test/p1-property.test.js` (5 tests) and `test/p1-differential.test.js` (5 tests), and extended `scripts/smoke.mjs` with the P1 chain, the cross-vendor demo, and the case library.
4. **Correction (smoke gate):** the first smoke assertion required `roiPeakTimeS >= inletPeakTimeS` ("local mixing must not advance the peak"). This is physically wrong for a sharp falling edge: the CTPA AIF drops steeply at end-of-injection, so Gaussian dispersion moves the apparent peak **earlier** (broadening `-2.50 s`), not later. The robust invariant is peak **broadening** (FWHM always grows) plus peak **attenuation**. Added an `fwhmS` metric and switched the smoke gate, `test/p1-imaging.test.js`, and `test/p1-differential.test.js` to assert `fwhmBroadeningS > 0` and `roiPeakMgMl < inletPeakMgMl`; CCTA additionally asserts the peak shifts later. The same correction was applied everywhere the old assertion appeared so the suites agree.

### P1 cross-vendor demo (core deliverable)

One fixed protocol + patient (Ultravist 370, 5 mL/s, 60 mL contrast + 30 mL saline, 20G, male 175 cm / 70 kg / 60 y, CO estimated, LBW) produce **one** concentration curve (peak **16.0407 mgI/mL**). That same curve is converted under four conditions; the differences are attributable to the imaging chain alone:

| Condition | HU/(mgI/mL) | Peak HU | Noise penalty | CNR proxy |
|---|---|---|---|---|
| EID 120 kVp | 25 | 401.02 | 1.00 | 16.0 |
| EID 80 kVp | 38 | 609.55 | 1.45 | 11.1 |
| PCCT CdTe 70 keV | 32 | 513.30 | 1.12 | 14.3 |
| PCCT deep-silicon 70 keV | 30 | 481.22 | 1.18 | 13.6 |

With the `stenosis_75` local-mixing geometry the same four curves are attenuated and delayed (EID 120 → 256.28 HU @ 17 s), demonstrating the 0D→3D seam. The demo carries the registry aggregate status **partially sourced**: source-backed values remain unvalidated estimates and every unsourced value remains an explicit illustrative placeholder, enforced by the calibration-guard tests and surfaced in the UI.

### P1 coupling contract and reserved seam

- `computeLocalMixing({aif, geometry, species})` is deterministic (no randomness, no surrogate). Ideal geometries: `straight`, `bifurcation`, `stenosis_50`, `stenosis_75`, `aneurysm`, each parameterized by `delayS`, `dispersionS`, `attenuation`.
- `createSurrogateSeam()` returns a frozen `{route: "undecided", candidates: ["FNO","GNN"], implemented: false}`. **Neither route is built** — the FNO-vs-GNN decision is deferred to P3, and the smoke test asserts `implemented === false`.
- `assertVariablePropertyAvailable()` throws, so the variable-property (viscosity/density) transport reserved for P2 cannot be silently approximated by the passive-scalar path.
- Case library: `generateCaseLibrary({targetCount: 54})` is deterministic (byte-identical on re-run) and every record validates against `p1-case-v1`.

## P2 verify-loop record

1. **Red:** the seven `test/p2-*.test.js` suites were written before their modules existed, so every one failed with `ERR_MODULE_NOT_FOUND`. They pin contract C (mesh-quality receipt), the cleaning pipeline, the dirty-STL regression set, variable-property transport, stratification, pulsatile flow, the nozzle anchor, the BodyDonor contract, and the P2 pipeline.
2. **Green:** implemented `shared/stl-io.mjs` (parse/serialize + surface ops), `shared/geometry-builders.mjs` (synthetic watertight primitives + defect injectors), `shared/mesh-quality.mjs` (contract C), `shared/stl-cleaning.mjs` (8-step surface repair + bounded-iteration gate), `shared/variable-property.mjs` (concentration-dependent viscosity/density + stratification), `shared/pulsatile.mjs` (cardiac waveform + steady-vs-pulsatile differential), `shared/nozzle-anchor.mjs`, `shared/bodydonor-contract.mjs`, and `shared/p2-pipeline.mjs`.
3. **Differential:** `test/p2-differential.test.js` pins the frozen P1 baseline (**513.3026 / 741.0932 HU** unchanged), asserts the passive variable-property path is byte-identical to the P1 kernel, and asserts the variable-property path is strictly below the passive peak.
4. **Corrections found by the tests:** (a) the orientation check had to be winding/volume based, not centroid based (a curved tube has interior-facing faces relative to its centroid); (b) the boundary-loop walker duplicated the closing vertex, creating degenerate fan triangles — replaced with `extractBoundaryLoops`; (c) the pulsatile pressure drop was first computed through the injection catheter with cardiac output, giving an absurd 476 psi — corrected to a lumped aortic-root segment at blood viscosity; (d) the naive O(n²) self-intersection scan made the report ~450 ms per mesh — bounded to a `-1` sentinel above 1000 faces.

### P2 deliverables and numbers

- **Mesh-quality gate (contract C):** `MESH_QUALITY_RECEIPT_VERSION = "p2-mesh-receipt-v1"`; hard gate **negative volume = 0**; non-orthogonality ≤ 135°, skewness < 0.9, min volume > 1e-6. A clean mesh of every geometry passes; an inverted mesh and a sliver mesh are both refused.
- **STL cleaning pipeline:** 9 independently-reported surface steps (duplicate/degenerate removal, orientation, non-manifold removal, component pruning, hole capping, re-orientation, extension, smoothing) with a bounded-iteration gate that flags over-cap cases for **manual intervention** rather than silently passing.
- **Dirty-STL regression set:** **12** labeled cases; auto-repair success **12/12 = 100%** (gate ≥ 90%) with **zero negative volume**.
- **Variable-property transport:** the passive path is byte-identical to P1; the variable-property path lowers the ROI peak from **12.559 → 11.776 mgI/mL (−6.2%)** with mean mixture viscosity **5.80 mPa·s**, and never creates mass.
- **Gravitational stratification:** the denser contrast layer settles below the interface (aneurysm acceptance case, interface at **2.57 mm**, `richLayerBelow = true`).
- **Pulsatile flow:** waveform `p2-pulsatile-v1`, cycle-mean-preserving; steady instantaneous peak **401.0 HU** vs pulsatile **1057.7 HU**, pulsatility index **2.27**, time-averaged WSS **0.21 Pa**.
- **FDA-nozzle anchor:** contraction pressure drop **0.365 psi** (within the illustrative reference band), jet length **24 mm**.
- **BodyDonor contract:** `p2-bodydonor-v1`; valid STL+metadata imports with provenance, missing metadata and unparseable STL both return structured failure receipts.
- **P2 pipeline:** `p2-pipeline-v1`, deterministic (byte-identical on re-run), carries the registry aggregate `calibrationStatus = "partially_sourced"` and states the boundary against the containerized 3D solve.

### P2 scope boundary

This is the deterministic **surface + 0D** spine. The containerized 3D CFD solve (PyVista repair / VMTK centerline / snappyHexMesh / OpenFOAM) remains the **second compute layer** and is not run here; the mesh-quality metrics are surface proxies carrying the same names and hard-gate semantics as the volumetric `checkMesh` receipt, so the gate wiring is identical when that stage is attached. **No surrogate route is chosen:** FNO vs GNN stays undecided and `createSurrogateSeam()` still reports `implemented: false`.

## P3 verify-loop record

1. **Red:** the seven `test/p3-*.test.js` suites were written before their modules existed, so every one failed with `ERR_MODULE_NOT_FOUND`. They pin the surrogate gate (TEC peak ≤10%, inference <100 ms), the inverse-optimization contract (structured objective, CI, infeasible report, 20-round hit-rate gate), Test Bolus calibration, the FNO + residual U-Net field surrogate, the discrete OEM acquisition protocols, and the P3 pipeline.
2. **Green:** implemented `shared/surrogate.mjs` (interpretable regression), `shared/inverse-optimize.mjs`, `shared/test-bolus.mjs`, `shared/field-surrogate.mjs` (FNO + residual U-Net), `shared/acquisition-protocol.mjs`, and `shared/p3-pipeline.mjs`.
3. **Differential:** `test/p3-differential.test.js` pins the frozen P1/P2 baselines (**513.3026 / 741.0932 HU** unchanged), asserts the surrogate approximates the 0D forward peak while the forward model stays authoritative (`authoritative: false` on the surrogate), and asserts the 0D surrogate never emits a 3D field (that is the FNO layer's job).
4. **Corrections found by the tests:** (a) a **linear** surrogate could not meet the 10% gate (77% error) and a plain quadratic plateaued at ~11–26% — the peak is strongly nonlinear in contrast volume and height, so the basis was moved to a **cubic polynomial in the logs of derived hemodynamic quantities** (iodine load, central blood volume, duration, CO), which reaches max error ~5%; (b) the plateau duration was first measured against the evaluation condition's fixed display target (350 HU), not the objective's `huMin`, giving false infeasibles — corrected to measure time-above-`huMin`; (c) the inner search used a different imaging condition than the forward recheck (slope 32 vs 25), so every candidate missed the band — both now share one scenario→imaging mapping; (d) `measureInferenceMs` used Node's `process.hrtime`, which is absent in the browser and silently threw inside the panel render — replaced with a platform-neutral clock.

### P3 deliverables and numbers

- **0D regression surrogate (route: lightweight regression, not an operator learner):** `SURROGATE_VERSION = "p3-surrogate-v1"`; 400 training samples; **held-out TEC peak error max 4.97%, mean 1.08%** (gate ≤10%); **single-shot inference 0.003 ms** (gate <100 ms); every prediction carries a 95% CI and an applicability-domain flag (`inDomain`), and out-of-domain queries return low confidence rather than extrapolating.
- **Inverse optimization:** `INVERSE_VERSION = "p3-inverse-v1"`; structured objective (HU band, platform, iodine ceiling; prose rejected); inner surrogate search + outer authoritative 0D recheck. Standard case set (**7 cases**): **hit rate 100% within ≤20 rounds** (gate: within 20 rounds), **iodine saving 19.4%** vs the 22.2 gI baseline. An unreachable target (5000–6000 HU) returns `feasible: false` with a reason and a nearest feasible point — never a fabricated protocol.
- **Test Bolus calibration:** `TEST_BOLUS_VERSION = "p3-test-bolus-v1"`; 12 mL reference bolus → fit of CO / central blood volume / dispersion. Calibrated main-bolus peak-time error **0.00 s** vs uncalibrated population-prior **0.50 s** (the calibrated twin beats the L1 baseline). Fit residual RMS 0.018 mgI/mL, parameter uncertainty reported.
- **3D field surrogate (route: FNO + residual U-Net):** `FIELD_SURROGATE_VERSION = "p3-field-surrogate-v1"`; covers the four fixed ideal families (straight / bifurcation / stenosis / aneurysm). The plain FNO's max field error is 0.023–0.064; the residual U-Net lowers it to 0.006–0.017 and **recovers 99–100% of the high-frequency energy** the truncated spectral modes drop in the jet/shear-layer region.
- **Discrete OEM acquisition protocols:** `ACQUISITION_PROTOCOL_VERSION = "p3-acquisition-v1"`; **12 discrete protocols** spanning PCCT (CdTe / CdZnTe / deep-silicon) and EID-CT (120 / 80, dual-source and wide-detector flavors). The acquisition **R-R mode is a discrete factor** (`dual_source_high_pitch_prospective` ×1.08, `wide_detector_one_beat_axial` ×0.94, `single_source_helical` ×1.00) carried into the HU conversion, plus a temporal-blur window. On one shared 120 kVp EID curve the two R-R modes differ by **56.1 HU (433.1 vs 377.0, ×1.15)** — the acquisition mode alone. The independent UI energy slider moves through cited discrete ladders rather than a continuous kVp axis; the baseline protocol's unit factor keeps the P1 HU conversion byte-identical.
- **P3 pipeline:** `p3-pipeline-v1`, deterministic (byte-identical on re-run), carries the registry aggregate `calibrationStatus = "partially_sourced"` and states the boundary against the containerized 3D solve.

### P3 scope boundary

The online **0D regression surrogate** and the **FNO + residual U-Net field surrogate** are **CFD-distilled approximations**, not the 3D CFD solve — that remains the **second compute layer** and is not run here. The 0D surrogate is deliberately a lightweight, interpretable regression (one named coefficient per term), **not** a field-to-field operator learner: the P3 gate (TEC peak ≤10% at <100 ms) does not require an operator learner, and the interpretable model is what the inverse optimizer's inner search needs. The FNO is only used where the surrogate must emit a **3D field** on the four fixed ideal-geometry families, with the residual U-Net backstopping the spectral bias in the jet/shear-layer region. CT hardware type and acquisition R-R mode remain discrete factors. Energy is an independent discrete-step control (EID kVp and PCCT VMI keV ladders), with its own per-type/per-energy calibration record — never a fabricated continuous setting. The **surrogate applicability domain is always labeled**: out-of-range queries return `inDomain: false`, never a silent extrapolation. All HU, field, and acquisition-factor values are **illustrative placeholders** unless their registry record is explicitly sourced.

## i18n record

- **Dictionary:** `shared/i18n.mjs` — platform-neutral ESM so the web app and the Mini Program scaffold can import the same strings.
- **Locales:** `zh` (default) and `en`; both define an identical key set (**224 keys each**; enforced by the missing-key gate).
- **Default:** `zh`, overridable by `localStorage["flowline.locale"]`; the persisted value is validated against the registered locales and falls back to the default.
- **Coverage:** every user-visible web string, including the hero, all control labels and option text, chart axis/ticks/target/peak labels, all metric labels and helpers, the variable-property strip, the candidate panel, the three method cards, the footer, and the `aria-label` values, resolves through the dictionary. No hardcoded user-visible string remains in `web/`.
- **Preserved unchanged:** the research-only labels, the calibration placeholder note, and all physics/numeric behavior. The headless check confirms the peak metric still renders as a plain `<number> HU` value in English.
- **Reusable strings:** Mini Program strings (`mp.*`) are included in the same dictionary so the scaffold can adopt them without a fork.

## Headless render gate

`test/headless.test.js` launches `Google Chrome --headless=new` with a temporary profile, serves the app from an ephemeral local port, and drives it over the DevTools Protocol (raw WebSocket, no browser-automation dependency). It asserts:

1. Default locale is `zh` with `document.documentElement.lang === "zh-CN"` and the Chinese research-only status text.
2. Clicking the visible `En` toggle sets locale `en`, switches `<html lang>` to `en`, renders `"Enhancement over time"`, and shows the English research-only text.
3. The chart/ROI label and the peak metric re-render in English while the numeric value is unchanged.
4. The independent energy control is a discrete slider: PCCT exposes 16 steps (40–190 keV) and EID exposes 5 steps (70–140 kVp). The CT selector contains all five types, including PCCT-CdZnTe.
5. `localStorage["flowline.locale"]` is `"en"`, then `"zh"` after toggling back.
6. After the round trip, no `[data-i18n]` node is left empty.

The check skips cleanly (rather than failing) on a machine without Google Chrome, so the rest of the suite stays runnable in a headless-only environment.

### Teardown (ENOTEMPTY fix)

`child.kill()` only delivers a signal; Chrome keeps flushing its temporary profile (and its helper processes) for a moment afterwards. Removing the profile directory immediately produced a deterministic `ENOTEMPTY` from `rmSync`. Teardown now:

1. `SIGKILL`s Chrome and **awaits its `exit` event** (bounded timeout) before touching the profile.
2. Removes the profile with a **bounded retry loop** that tolerates `ENOTEMPTY`/`EBUSY`/`ENOENT` instead of failing the test on cleanup alone.

Verification: the headless gate passes 5/5 consecutive runs with **zero** leftover `/tmp/flowline-chrome-*` directories, and `npm run verify` passes twice in a row (see the i18n record).

## Pinned numerical anchors

- 20G catheter-only Hagen–Poiseuille case: 0.75 mm ID, 32 mm, 8.0 mPa·s, 5 mL/s → **23.9 psi ±2%**.
- Local loss, 20G at 5 mL/s → **about 19 psi**; 22G at 5 mL/s → **about 66 psi** using the documented aggregate `K = 1.86`.
- Injector behavior is a hard piecewise model: constant requested flow at or below 300 psi; monotonically solved pressure-clamped flow above it.

## Diff-triggered checklist

Update the applicable gate(s) when a diff changes any of the following:

- `shared/zero-d.mjs` pressure physics → pressure anchors, property grid, and differential solver check.
- Catalog value / new agent → catalog null-preservation test; verify source/region and temperature endpoints.
- Imaging calibration → CNR/noise contract test and condition-specific UI check.
- Patient / data contract → `co_source`, LBW/BSA assertions and contract snapshot.
- UI wiring → headless render gate (`npm run test:headless`) plus the Node E2E smoke gate.
- Imaging calibration → CNR/noise contract test and condition-specific UI check.
- `shared/imaging.mjs` (conditioned HU) → `test/p1-imaging.test.js` calibration-guard, linearity, noise-derivation, and display-separation tests.
- `shared/local-mixing.mjs` (0D→3D coupling) → `test/p1-differential.test.js` (identity geometry must reproduce the 0D-only curve and HU exactly) plus the FWHM-broadening/attenuation assertions; keep `assertVariablePropertyAvailable` throwing and `createSurrogateSeam().implemented === false`.
- `shared/cross-vendor-demo.mjs` or the demo table → `test/p1-imaging.test.js` four-condition pin and the smoke gate's four-distinct-peaks + case-library determinism checks.
- `shared/stl-io.mjs` / `shared/stl-cleaning.mjs` / `shared/mesh-quality.mjs` → `test/p2-stl-cleaning.test.js` and `test/p2-mesh-quality.test.js`; the negative-volume hard gate must stay 0 and the regression success rate must stay ≥ 90%.
- `shared/variable-property.mjs` → `test/p2-variable-property.test.js` and the passive-path identity in `test/p2-differential.test.js` (the passive path must stay byte-identical to the P1 kernel).
- `shared/pulsatile.mjs` → `test/p2-pulsatile.test.js` (cycle-mean preservation, periodicity, steady-vs-pulsatile differential).
- `shared/nozzle-anchor.mjs` → `test/p2-nozzle.test.js`; the reference band must stay marked `public_benchmark` and illustrative until digitized.
- `shared/bodydonor-contract.mjs` → `test/p2-bodydonor.test.js` (missing metadata and unparseable STL must both fail with a structured receipt).
- `shared/p2-pipeline.mjs` → `test/p2-pipeline.test.js` and the P2 branch of the smoke gate.
- `shared/surrogate.mjs` → `test/p3-surrogate.test.js` and the surrogate differential in `test/p3-differential.test.js`; the held-out TEC peak error must stay ≤ 10% and inference < 100 ms, and out-of-domain queries must stay flagged (`inDomain: false`).
- `shared/inverse-optimize.mjs` → `test/p3-inverse.test.js`; the structured-objective parse, the CI on every feasible solution, the infeasible-with-reason report, and the ≤20-round hit-rate gate must hold.
- `shared/test-bolus.mjs` → `test/p3-calibration.test.js`; the calibrated main-bolus peak-time error must not exceed the uncalibrated baseline.
- `shared/field-surrogate.mjs` → `test/p3-field-surrogate.test.js`; the residual U-Net must not worsen the field, and the FNO spectral bias must be reported and recovered.
- `shared/spectrum.mjs` / `shared/acquisition-protocol.mjs` → `test/imaging-remodel.test.js` and `test/p3-acquisition.test.js`; CT type, detector material, energy ladder, and acquisition R-R mode must stay discrete. The independent energy slider must map indexes to the cited EID kVp or PCCT keV ladder, and the baseline protocol's unit factor must keep the P1 HU conversion byte-identical.
- `shared/p3-pipeline.mjs` → `test/p3-pipeline.test.js` and the P3 branch of the smoke gate.
- Any new or changed user-visible string → add the key to **both** locales in `shared/i18n.mjs`; the missing-key gate fails on a one-sided key, and the headless gate fails on an untranslated `[data-i18n]` node.
- Locale toggle / persistence → headless render gate (round trip and `localStorage` assertions).
- Mini Program adapter → verify import is still from `shared/zero-d.mjs` and `shared/i18n.mjs`, not a forked calculator or dictionary.

## Limits

This P0/P1/P2/P3 suite confirms code-level invariants, not clinical validity. The P1 local-mixing stage is a deterministic lumped transport kernel on parameterized ideal geometries — **not** a CFD solve — and the four-condition HU curves include source-backed but locally unvalidated estimates as well as explicit illustrative placeholders. The P2 STL cleaning pipeline is a deterministic surface stage; the containerized 3D mesher/CFD solve is the second compute layer and is not run here. The P2 mesh-quality metrics are surface proxies with the same names and hard-gate semantics as the volumetric `checkMesh` receipt. The nozzle reference band and the stratification / pulsatile parameters are illustrative placeholders. The P3 online 0D surrogate is an **interpretable regression distilled from the 0D engine**, and the P3 3D field surrogate is a **self-contained FNO + residual U-Net trained on analytic ideal-geometry fields** — neither is a real CFD solve; the containerized 3D CFD solve remains the second compute layer and is not run here. The P3 discrete OEM acquisition protocols and their HU factors / temporal-blur windows are **illustrative placeholders**; the surrogate labels its applicability domain and never extrapolates silently. Variable-property transport is implemented in P2 but remains a lumped model, not a multicomponent CFD solve. Published TEC/AIF reference curves, a real 3D solve, digitized benchmark calibration, and clinical-data validation of the Test Bolus calibration remain required before any clinical-research validation claim.
