# P0/P1/P2/P3 handoff findings — 0D hemodynamics sandbox

**Status:** implemented, locally committed, and locally verified.  
**Commits:** `fc9eb97` (P0 web sandbox), `142bef2` (handoff findings), `32b0f80` (zh/en i18n), `8e9f6f5` (i18n handoff note), `4990a15` (headless teardown fix), `14e3e8c` (P1 0D→3D HU coupling)  
**Remote actions:** none (no push, no merge).  
**Research-use status:** all UI and documentation surfaces label the prototype as research-only / not clinical decision support.

## Phase addendum — P1: 0D→3D coupling + virtual HU + cross-vendor demo

- **Deliverable 1 — 0D→3D coupling + conditioned virtual HU.** The 0D engine output is consumed as an arterial input function (AIF) by a deterministic local-mixing stage (`shared/local-mixing.mjs`) over parameterized ideal geometries (`straight`, `bifurcation`, `stenosis_50`, `stenosis_75`, `aneurysm`), and the local ROI concentration is converted to HU per imaging condition (`shared/imaging.mjs`). The imaging registry was moved out of `shared/zero-d.mjs` into `shared/imaging.mjs` and re-imported; **all P0 baseline numbers are byte-identical after the refactor** (513.3026 / 741.0932 / 834.1167 HU).
- **Deliverable 2 — cross-vendor four-curve demo (P1 core product).** One fixed protocol + patient (Ultravist 370, 5 mL/s, 60 mL + 30 mL saline, 20G, male 175 cm/70 kg/60 y, CO estimated, LBW) → **one** concentration curve (peak **16.0407 mgI/mL**) → four HU curves:

  | Condition | HU/(mgI/mL) | Peak HU | Noise penalty | CNR proxy |
  |---|---|---|---|---|
  | EID 120 kVp | 25 | 401.02 | 1.00 | 16.0 |
  | EID 80 kVp | 38 | 609.55 | 1.45 | 11.1 |
  | PCCT CdTe 70 keV | 32 | 513.30 | 1.12 | 14.3 |
  | PCCT deep-silicon 70 keV | 30 | 481.22 | 1.18 | 13.6 |

  With the `stenosis_75` geometry the four curves attenuate and delay (EID 120 → **256.28 HU @ 17 s**), demonstrating the 0D→3D seam. The web UI renders the four curves + comparison table (localized), with a geometry selector; the same demo is a Node core output.
- **Hard constraints honored:** calibration values are explicitly `CALIBRATION_STATUS = "illustrative_placeholder"` (asserted by tests and shown in the UI); catalog guards and research-only labels are intact; every new user-visible string is in `shared/i18n.mjs` in **both** locales (**138 keys each**, Chinese default).
- **No surrogate route chosen:** `createSurrogateSeam()` is a frozen `{route: "undecided", candidates: ["FNO","GNN"], implemented: false}` no-op; the smoke gate asserts `implemented === false`. `assertVariablePropertyAvailable()` throws, so P2's variable-property transport cannot be silently approximated. The coupling is deterministic (no randomness).
- **Case library:** `generateCaseLibrary({targetCount: 54})` produces **54** schema-valid `p1-case-v1` records, byte-identical on re-run.
- **Correction caught by the verify-loop:** the first smoke gate asserted the ROI peak could not move earlier than the inlet peak. That is physically wrong for the sharp-falling-edge CTPA AIF, where dispersion moves the apparent peak **earlier** (broadening `-2.50 s`). The robust invariant is peak **broadening** (FWHM, always positive) plus peak **attenuation**; an `fwhmS` metric was added and the assertion was corrected in the smoke gate and both P1 test files.
- **Verification:** `npm run verify` **green twice in a row**: 7 baseline-unit + 5 property + 2 differential + 7 i18n + **18 P1** + 1 headless tests (**40 total**), 0 failures, plus E2E smoke PASS. Headless gate now also asserts the P1 demo (four curves, four table rows, localized stage/labels) renders and survives the locale round trip. Zero leftover `/tmp/flowline-chrome-*` dirs.

## Phase addendum — P3: surrogate + inverse optimization + calibration + discrete OEM protocols

- **Deliverable 1 — online 0D surrogate (route: lightweight regression, operator-set).** `shared/surrogate.mjs` (`p3-surrogate-v1`): an interpretable Bayesian (ridge) regression over a **cubic polynomial basis in the logs of derived hemodynamic quantities** (iodine load, central blood volume, injection duration, cardiac output) — NOT a field-to-field operator learner. The design gate does not need one. **Held-out TEC peak error max 4.97% / mean 1.08%** (gate ≤10%); **single-shot inference 0.003 ms** (gate <100 ms). Every prediction carries a 95% CI and an applicability-domain flag; out-of-domain queries return `inDomain: false`, never a silent extrapolation.
- **Deliverable 2 — inverse optimization.** `shared/inverse-optimize.mjs` (`p3-inverse-v1`): structured objective (HU band / platform / iodine ceiling; prose rejected), **inner surrogate search + outer authoritative 0D recheck** (the offline 3D recheck is the second compute layer). Standard case set (7 cases): **hit rate 100% within ≤20 rounds**, **iodine saving 19.4%** vs the 22.2 gI baseline. Feasible solutions carry a CI; an unreachable target returns `feasible: false` with a reason and a nearest feasible point — never a fabricated protocol.
- **Deliverable 3 — Test Bolus calibration.** `shared/test-bolus.mjs` (`p3-test-bolus-v1`): 12 mL reference bolus → fit of CO / central blood volume / dispersion. Calibrated main-bolus peak-time error **0.00 s** vs uncalibrated population-prior **0.50 s** (calibrated beats the L1 baseline). Fit residual RMS 0.018 mgI/mL; parameter uncertainty reported.
- **Deliverable 4 — 3D field surrogate (FNO + residual U-Net).** `shared/field-surrogate.mjs` (`p3-field-surrogate-v1`) on the four fixed ideal families (straight / bifurcation / stenosis / aneurysm). Plain FNO max field error 0.023–0.064; the **residual U-Net lowers it to 0.006–0.017** and recovers **99–100% of the high-frequency energy** the truncated spectral modes drop in the jet/shear-layer region (the operator-noted spectral-bias fix).
- **Deliverable 5 — discrete OEM acquisition protocols (user-added constraint, this phase).** `shared/acquisition-protocol.mjs` (`p3-acquisition-v1`): **9 discrete protocols** across PCCT (CdTe / deep-silicon) and EID-CT (120 / 80, dual-source and wide-detector flavors). The acquisition **R-R mode is a discrete indexed factor** (`dual_source_high_pitch_prospective` ×1.08, `wide_detector_one_beat_axial` ×0.94, `single_source_helical` ×1.00) carried into the HU conversion, plus a temporal-blur window. On one shared 120 kVp EID curve the two R-R modes differ by **56.1 HU (433.1 vs 377.0, ×1.15)** — attributable to the acquisition mode alone. **No continuous kVp axis, no tube-voltage slider**; the baseline protocol's unit factor keeps the P1 HU conversion byte-identical.
- **Hard constraints honored:** HU calibration stays `illustrative_placeholder`; all new strings in `shared/i18n.mjs` in **both** locales (**224 keys each**, Chinese default); surrogate applicability domain always labeled; the coupling stays deterministic.
- **Corrections caught by the verify-loop:** (a) a linear surrogate could not meet the 10% gate (77%) and a plain quadratic plateaued at ~11–26% → moved to a cubic-in-logs basis (~5%); (b) the plateau was measured against the evaluation's fixed display target instead of the objective's `huMin` → corrected; (c) the inner search and the forward recheck used different imaging conditions (slope 32 vs 25) → unified; (d) `measureInferenceMs` used Node's `process.hrtime`, absent in the browser, which silently broke the panel render → replaced with a platform-neutral clock.
- **Verification:** `npm run verify` **green twice**: 7 unit + 5 property + 2 differential + 10 i18n + 18 P1 + 47 P2 + **45 P3** + 1 headless (**135 total**), 0 failures, plus E2E smoke PASS (`P3: surrogate peak err 5.0%, inference 0.003 ms, inverse hit 100% in <=20 rounds, calibration, FNO+U-Net field surrogate, 9 discrete OEM protocols`). `test/p3-differential.test.js` pins the frozen P1/P2 baselines (**513.3026 / 741.0932 HU** unchanged). Zero leftover `/tmp/flowline-chrome-*` dirs.
- **Screenshots:** `docs/p3-web-zh.png`, `docs/p3-web-en.png`.

## Phase addendum — P2: STL cleaning + variable property/stratification + pulsatile

- **Deliverable 1 — STL cleaning pipeline (contract C).** `shared/stl-io.mjs` (binary/ascii STL parse + serialize, indexed-mesh surface ops), `shared/geometry-builders.mjs` (synthetic watertight primitives + seven defect injectors), `shared/mesh-quality.mjs` (`p2-mesh-receipt-v1`), and `shared/stl-cleaning.mjs` (9 independently-reported repair steps with a bounded-iteration gate). Contract C hard-gates **negative volume = 0**; non-orthogonality ≤ 135°, equiangle skewness < 0.9, min volume > 1e-6 → auto-return to cleaning; an over-cap case is flagged for **manual intervention** rather than silently passed.
- **Dirty-STL regression set:** **12** labeled cases; auto-repair success **12/12 = 100%** (gate ≥ 90%) with **zero negative volume**.
- **Deliverable 2 — variable viscosity/density + gravitational stratification.** `shared/variable-property.mjs`: concentration-dependent mixture viscosity (saline ↔ agent) and linear density mixing; the **passive path delegates to the P1 kernel and is byte-identical**; the variable-property path lowers the ROI peak **12.559 → 11.776 mgI/mL (−6.2%)** (mean mixture viscosity **5.80 mPa·s**) and never creates mass. The denser contrast settles below the interface in the aneurysm acceptance case (interface **2.57 mm**, `richLayerBelow = true`).
- **Deliverable 3 — pulsatile flow.** `shared/pulsatile.mjs` (`p2-pulsatile-v1`): cycle-mean-preserving raised-cosine systolic + diastolic-plateau waveform, Gosling pulsatility index, time-averaged quantities, and a steady-vs-pulsatile differential. Steady instantaneous peak **401.0 HU** vs pulsatile **1057.7 HU**; pulsatility index **2.27**; time-averaged WSS **0.21 Pa** on a 24 mm aortic-root proxy. The pressure drop is a lumped aortic-root segment at blood viscosity (**not** the injection catheter).
- **Anchors:** FDA-nozzle public benchmark (`shared/nozzle-anchor.mjs`): contraction pressure drop **0.365 psi** (within the illustrative reference band), jet length **24 mm**. BodyDonor import contract (`shared/bodydonor-contract.mjs`, `p2-bodydonor-v1`): missing metadata and unparseable STL both return structured failure receipts. P2 pipeline (`shared/p2-pipeline.mjs`, `p2-pipeline-v1`) is deterministic (byte-identical on re-run) and carries `calibrationStatus = "illustrative_placeholder"`.
- **Hard constraints honored:** HU calibration stays `illustrative_placeholder` (asserted by tests, shown in the UI); every new string is in `shared/i18n.mjs` in **both** locales (**173 keys each**, Chinese default); **no surrogate route chosen** — `createSurrogateSeam()` still reports `implemented: false`, FNO vs GNN remains undecided; the coupling is deterministic with one clean seam.
- **Corrections caught by the verify-loop:** (a) orientation check had to be winding/volume based, not centroid based (a curved tube's faces point inward relative to its centroid); (b) the boundary-loop walker duplicated the closing vertex — replaced with `extractBoundaryLoops`; (c) the pulsatile pressure drop was first computed through the injection catheter with cardiac output, giving an absurd **476 psi** — corrected to a lumped aortic-root segment at blood viscosity; (d) the naive O(n²) self-intersection scan cost ~450 ms/mesh — bounded to a `-1` sentinel above 1000 faces.
- **Verification:** `npm run verify` **green**: 7 baseline-unit + 5 property + 2 differential + 8 i18n + **18 P1** + **47 P2** + 1 headless tests (**88 total**), 0 failures, plus E2E smoke PASS (`STL cleaning 12/12, variable property, pulsatile, nozzle anchor`). `test/p2-differential.test.js` pins the frozen P1 baseline (**513.3026 / 741.0932 HU** unchanged) and asserts the passive path stays byte-identical to the P1 kernel. Zero leftover `/tmp/flowline-chrome-*` dirs.
- **Screenshots:** `docs/p2-web-zh.png`, `docs/p2-web-en.png`.

## Phase addendum — zh/en i18n (commit `32b0f80`)

- **Shared dictionary:** `shared/i18n.mjs`, platform-neutral ESM; **112 keys per locale**, Chinese (`zh`) default, English (`en`) secondary. Every user-visible web string resolves through it — no hardcoded user-visible string remains in `web/`.
- **Toggle + persistence:** a visible `中文 / English` toggle in the masthead sets `document.documentElement.lang` and persists to `localStorage["flowline.locale"]`; an unregistered stored value falls back to the default.
- **Mini Program reuse:** the scaffold imports the same dictionary (`mp.*` keys) via `pages/index/adapter.js`; it is not a fork.
- **Behavior unchanged:** physics and all numbers are untouched. The default view still shows Ultravist 370 · PCCT CdTe 70 keV · **513.3 HU @ 16.3 s**, system pressure **124.1 psi**, total iodine **22.2 gI**, CO 4.8 L/min · CBV 1055.1 mL (LBW). Research-only labels and the calibration placeholder note are preserved in both locales.
- **Verification:** `test/i18n.test.js` (6 tests: locale registration, two missing-key gates, interpolation, preserved labels) and `test/headless.test.js` (real headless Chrome over CDP: toggle round trip, `lang`, `localStorage`, and a no-empty-`[data-i18n]` check). Full `npm run verify` is green: 21 + 5 + 2 + 6 + 1 tests, 0 failures, plus E2E smoke.
- **Regression caught by the new gates:** an early draft rebuilt the agent/imaging option lists on every locale switch, which silently reset the selected agent (Ultravist 370 → 300) and changed the displayed peak. Option lists are now built once; the headless check asserts selection and the peak value survive a locale switch.
- **Screenshots:** `docs/p0-web-zh.png`, `docs/p0-web-en.png`.

## Fix addendum — headless teardown ENOTEMPTY race (commit `4990a15`)

- **Symptom:** `npm run verify` failed deterministically at `test/headless.test.js` with `ENOTEMPTY: Directory not empty` from `rmSync` in the teardown, leaving `/tmp/flowline-chrome-*` dirs behind. The i18n logic and all locale/missing-key tests were unaffected.
- **Root cause (harness only):** `child.kill()` only delivers a signal and returns immediately. Chrome kept flushing its temporary profile (and its helper processes) for a moment afterwards, so removing the profile directory right away intermittently hit a still-busy dir.
- **Fix:** teardown now `SIGKILL`s Chrome and **awaits its `exit` event** (bounded timeout) before touching the profile, then removes it with a **bounded retry loop** that tolerates `ENOTEMPTY`/`EBUSY`/`ENOENT`. Cleanup can no longer fail the test on its own.
- **Scope:** only `test/headless.test.js` and the teardown note in `docs/verification.md`. **No i18n behavior, UI strings, physics, or numbers changed.**
- **Evidence:** headless gate **5/5 consecutive passes** with **zero** leftover `/tmp/flowline-chrome-*` dirs; `npm run verify` **green twice in a row**, 35/35 tests each (21 main + 5 property + 2 differential + 6 i18n + 1 headless), 0 failures, E2E smoke PASS.

## Delivered

1. **Runnable Web 0D prototype**
   - Start with `npm run serve`, then open `http://127.0.0.1:4173`.
   - Interactive CCTA/CTPA inputs produce aortic and target-ROI enhancement curves, pressure/effective flow/injection duration, iodine metrics, and a bounded inverse preview.
   - UI screenshots: `docs/p0-web-zh.png`, `docs/p0-web-en.png`.

2. **Shared calculation engine** — `shared/zero-d.mjs`
   - Fixed four compartments: right heart, pulmonary circulation, left heart, aortic root.
   - Separate catheter and extension-tube segments; Hagen–Poiseuille friction plus `Kρv²/2` local loss.
   - Constant requested rate at/below 300 psi; monotone pressure-clamped solve above it.
   - Saline uses a Blasius turbulent branch at high Reynolds number.
   - Contrast phase takes catalog-backed temperature-dependent viscosity and density; phase state is exposed on the output. It is not treated as a passive scalar.
   - Central blood volume takes only `LBW` or `BSA`; direct TBW blood-volume calculation is rejected.
   - Patient contract includes `co_source` labels (`measured`, `estimated_from_demographics`, `test_bolus_calibrated`).
   - `ImagingCondition` includes noise penalty, CNR soft reference, and patient attenuation interface; WW/WL remain only in the separate evaluation/display condition.

3. **Catalog guard**
   - EU-primary values have been entered only where source cells in `contrast-agents-catalog.md` are verified.
   - Unverified cells are retained as `null`; no interpolation/filling is used.
   - The Web selector offers only fully runnable entries with both density endpoints verified (Ultravist 300/370, Visipaque 320). The shared catalog preserves partially verified entries without fabricating density values.

4. **WeChat Mini Program scaffold only** — `miniprogram/`
   - No AppID, account, network calls, persistence, or clinical workflow.
   - `pages/index/adapter.js` imports `../../../shared/zero-d.mjs`; it is explicitly a bundling seam for the same Web engine.

5. **Verification framework** — `docs/verification.md`
   - verify-loop record (red test first), unit anchors, property checks, differential checks, E2E smoke, gate isolation, and diff-triggered checklist.
   - `npm run verify`: **PASS**. It runs **135** tests total — 7 main, 5 property, 2 differential, 10 i18n, 18 P1, 47 P2, 45 P3, 1 headless — plus both CCTA/CTPA smoke paths and the P1/P2/P3 chains.
   - Pinned pressure checks passed: 20G catheter-only H–P **23.9 psi ±2%**; local loss approximately **19 psi** (20G) and **66 psi** (22G).
   - Browser QA: local UI loaded without console errors; inverse candidate and apply flow were manually exercised.

## Important limitations / follow-up gates

- HU calibration values are conspicuously marked **illustrative placeholders** (`CALIBRATION_STATUS = "illustrative_placeholder"`). They must be replaced by versioned PCCT-CdTe/EID phantom/literature calibration before external or research-validation claims.
- The P1 local-mixing stage is a **deterministic lumped transport kernel on ideal geometries, not a CFD solve**. A real 3D solve (or the P3 surrogate) is still required; the FNO-vs-GNN decision is deferred and neither route is built.
- Variable-property (viscosity/density) transport is now **implemented in P2** (`shared/variable-property.mjs`), but it is a lumped model, not a multicomponent CFD solve. The P1 kernel's `assertVariablePropertyAvailable()` still throws so the P1 passive path cannot silently absorb it; P2's separate module lifts the guard for its own path.
- The P2 STL cleaning pipeline is a **deterministic surface stage**; the containerized 3D mesher/CFD solve (PyVista / VMTK / snappyHexMesh / OpenFOAM) is the **second compute layer** and is not run here. The mesh-quality metrics are surface proxies carrying the same names and hard-gate semantics as the volumetric `checkMesh` receipt.
- The nozzle reference band, the stratification parameters, and the pulsatile waveform parameters are **illustrative placeholders**, not digitized benchmark values.
- The P3 online 0D surrogate is an **interpretable regression distilled from the 0D engine**, and the P3 3D field surrogate is a **self-contained FNO + residual U-Net trained on analytic ideal-geometry fields** — neither is a real CFD solve. The containerized 3D CFD solve remains the **second compute layer** and is not run here. The P3 discrete OEM acquisition protocols and their HU factors / temporal-blur windows are **illustrative placeholders**. The surrogate labels its applicability domain and never extrapolates silently. The **FNO-vs-GNN seam is now resolved in favor of FNO** for the 3D field route (on the four fixed ideal families), while the 0D fast surrogate deliberately uses a lightweight regression; the P1 `createSurrogateSeam()` remains the historical no-op record.
- This is a code-invariant verification suite, **not clinical validation**. Published CCTA/CTPA TEC/AIF reference curve digitization and quantitative error gates (TTP ≤2 s; peak ≤15%) remain open. The Test Bolus calibration is validated only against a synthetic reference curve, not clinical data.
- The current 0D model has no recirculation or individual-patient calibration fit; these are deliberately out of the minimal four-compartment scope.
- Only fully verified density entries appear in the interactive selector. To expose catalog entries such as Omnipaque/Iomeron/Xenetix/Optiray, first fill their source-verified density endpoints in the catalog; do not interpolate them.
- A genuine Mini Program build/bundle is still needed once an AppID/account and toolchain are available. It must retain the shared engine rather than fork its physics.
- The browser gate is automated: `test/headless.test.js` drives real headless Chrome over CDP (incl. the P1 demo). It skips cleanly where Chrome is absent.

## File map

- `README.md` — run steps, architecture, constraints.
- `shared/zero-d.mjs` — shared 0D physics/data contract.
- `shared/imaging.mjs` — conditioned virtual-HU registry (`ImagingCondition`, `EvaluationCondition`, `concentrationToHu`, attenuation, noise/CNR).
- `shared/local-mixing.mjs` — P1 0D→3D local-mixing stage, ideal geometry library, reserved surrogate seam.
- `shared/cross-vendor-demo.mjs` — P1 cross-vendor four-curve demo, case-record schema, deterministic case library.
- `shared/stl-io.mjs` — P2 STL parse/serialize + indexed-mesh surface ops (watertightness, orientation, boundary loops, extension, smoothing).
- `shared/geometry-builders.mjs` — P2 synthetic watertight primitives + defect injectors + 12-case dirty regression set.
- `shared/mesh-quality.mjs` — P2 contract C mesh-quality receipt (`p2-mesh-receipt-v1`).
- `shared/stl-cleaning.mjs` — P2 9-step surface cleaning pipeline with a bounded-iteration gate.
- `shared/variable-property.mjs` — P2 concentration-dependent viscosity/density + gravitational stratification.
- `shared/pulsatile.mjs` — P2 cardiac waveform, pulsatility index, steady-vs-pulsatile differential.
- `shared/nozzle-anchor.mjs` — P2 FDA-nozzle public-benchmark anchor.
- `shared/bodydonor-contract.mjs` — P2 BodyDonor segmentation import contract (`p2-bodydonor-v1`).
- `shared/p2-pipeline.mjs` — P2 pipeline orchestrator + deterministic case library (`p2-pipeline-v1`).
- `shared/surrogate.mjs` — P3 online 0D regression surrogate (`p3-surrogate-v1`).
- `shared/inverse-optimize.mjs` — P3 inverse optimization (`p3-inverse-v1`).
- `shared/test-bolus.mjs` — P3 Test Bolus calibration (`p3-test-bolus-v1`).
- `shared/field-surrogate.mjs` — P3 FNO + residual U-Net 3D field surrogate (`p3-field-surrogate-v1`).
- `shared/acquisition-protocol.mjs` — P3 discrete OEM acquisition protocols (`p3-acquisition-v1`).
- `shared/p3-pipeline.mjs` — P3 pipeline orchestrator + case library (`p3-pipeline-v1`).
- `shared/i18n.mjs` — shared zh/en dictionary and translator.
- `web/` — local Web UI (incl. the P1 cross-vendor demo section and the P2/P3 panels).
- `miniprogram/` — non-blocking scaffold.
- `test/` — unit, property, differential, i18n, P1 (imaging/coupling/differential), P2 (8 suites), P3 (7 suites), and headless render tests.
- `scripts/smoke.mjs` / `scripts/serve.mjs` — E2E smoke and local host.
- `docs/verification.md` — gates, verify-loop records, and diff-triggered checklist.
