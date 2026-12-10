# P0 verification framework

## Rheology topology banner — direct reference port

Following a second visual review, the banner now ports the shader and geometry mechanics directly from the supplied `docs/reference-rheology-hero.html`. The adaptation is deliberately limited to the strip container, Flow-Image's light Radix presentation, and a light liquid / dark-indigo topology palette; it does not carry over the reference page's dark full-screen presentation or Inter typography.

**Red first.** `test/rheology-field.test.js` pins the three mode definitions and the reference mode targets, wireframe-default behavior, monotone/saturating shear response, deterministic spring convergence, viscosity damping, viscoelastic trail lag, pulse/shear-energy relaxation, and the reduced-motion/WebGL/visibility render policy. `test/banner-ui.test.js` pins the direct port's reference shader signatures, finite-difference normals, 256×256 surface and 128×128 wireframe geometry, all rheology terms, local vendor wiring, light palette, and Flow-Image font-token use.

- **Direct topology port:** the banner draws the reference 256×256 deformed liquid surface below its 128×128 topology-wire overlay. **Topology wireframe** is the default, using the reference target values: 0.88 wire opacity over a 0.06 surface opacity. Hybrid and liquid modes retain the reference targets.
- **Direct rheology port:** 3D simplex noise, 2D curl noise, `evaluateRheologyField`, finite-difference normals, low-speed viscous well and trail wake, high-speed capillary ripples and ridged shear thickening, and radial pulse propagation are ported from the reference shader. The existing platform-neutral module supplies the equivalent reference spring-damper pointer, viscoelastic trail, shear relaxation, and pulse integration.
- **Bounded presentation and fallback:** the field is confined to the banner, uses a capped DPR, pauses off-screen, renders one static frame under reduced motion, and leaves the semantic CSS banner intact when WebGL or the local dynamic import is unavailable. It uses the vendored Three.js v0.160.0 module only; there is no runtime CDN fetch and no calculation-state access.
- **Screenshots:** the existing live-WebGL wireframe captures are `docs/banner-web-zh.png` and `docs/banner-web-en.png`; recapture remains pending because this session's browser bridge could not attach to the already-running profile.

## Local font vendoring — offline Flow-Image typography

Flow-Image no longer has a runtime Google Fonts dependency. The exact CSS request formerly imported by `web/styles.css` is fully self-hosted under `web/vendor/fonts/`: DM Sans optical-size **9–40** at weights **400, 500, 600, 700**, and IBM Plex Mono at weights **400, 500**. All 14 WOFF2 Unicode-subset assets emitted for that request are committed, including the Latin, Latin Extended, Cyrillic, Vietnamese, and symbols subsets the browser selects with `unicode-range`.

- **No token or fallback change:** the existing `--sans` token remains `"DM Sans", "PingFang SC", "Microsoft YaHei", sans-serif`; `--mono` remains `"IBM Plex Mono", "SFMono-Regular", Consolas, monospace`. Each `@font-face` uses those same family names, normal style, the exact requested weights, `font-display: swap`, and local relative URLs. The visual type stack therefore stays unchanged while the network dependency disappears.
- **Red-first tests:** `test/font-vendoring.test.js` was added before the local assets and face declarations. It first failed on the former `@import`, missing local family/weight declarations, and missing WOFF2 assets. The isolated `npm run test:fonts` gate now asserts no `fonts.googleapis.com` or `fonts.gstatic.com` reference in the app stylesheet, no stylesheet `@import`, all requested family/weight declarations, unchanged font tokens, every declared local WOFF2 file, and its WOFF2 signature.
- **Offline browser check:** `test/headless.test.js` waits for `document.fonts.ready`, requires loaded local DM Sans and IBM Plex Mono faces, and fails if the clean navigation's resource timing contains a Google Fonts URL. The local static server serves the vendored files, so this proves the page renders with the vendored fonts rather than a cached CDN response.
- **Scope note:** the historical standalone design artifact `xie-liu-dong-li-xue-sha-he-she-ji-fang-an.html` is not part of the Flow-Image application path. The app itself (`web/`, `shared/`, scripts, and tests) contains no Google Fonts host reference.
- **Verification:** `npm run verify` green twice; frozen P1/P2 baselines remain **513.3026 / 741.0932 HU**. Fresh Chinese capture: `docs/fonts-vendored-zh.png`.

## Flow banner, current-scenario copy, and flat card navigation

This focused UI pass adds a lightweight interactive Flow-Image masthead without changing the calculation engine, then brings the copy and navigation treatment into line with the current scenarios. It started red-first with `test/banner-ui.test.js`: the absent local Three.js module, banner mount point, current-scenario scope copy, phase-label-free 3D copy, and sharp-cornered card navigation each produced a failing assertion before implementation.

- **Mesh rheology artwork:** `web/flow-banner.mjs` renders a low-density 54×26 shader mesh only when WebGL and normal motion are available. Pointer velocity deposits a decaying curl impulse into the mesh so movement visibly perturbs the flow field. `IntersectionObserver` pauses off-screen rendering, device pixel ratio is capped at 1.5, and it is visually and computationally isolated from the calculation workbench. `prefers-reduced-motion`, unavailable WebGL, dynamic-import failure, and any runtime error leave the semantic header and CSS gradient fallback intact.
- **Offline dependency:** Three.js **v0.160.0** is vendored at `web/vendor/three.module.min.js` from the pinned jsDelivr ES-module build. SHA-256: `3e690ac7d180b0aadf0891bea39eec643e29e2d3e75c99b18689518665f69ba6`. The browser imports only this local file; no runtime CDN request or new package dependency is introduced.
- **Copy:** the hero now covers CTA and contrast-enhanced CT injection protocols across coronary/pulmonary CTA, head-neck CTA, abdominal liver CTA, and the principal cardiopulmonary pathways. Local 3D copy describes the straight-tube reference, bifurcation, stenosis, and liver dual-input panels rather than exposing internal `P5`/`P6` labels. All new text is in `shared/i18n.mjs`, Chinese remains the default, and both locales retain the exact same dictionary key set.
- **Flat navigation:** breadcrumb cards and number markers have square corners, contiguous 0.5px dividers, and no shadow treatment while retaining the existing Radix slate/blue palette, focus treatment, sticky behavior, and mobile horizontal scrolling.
- **Evidence:** screenshots captured against a live WebGL-enabled local page are `docs/banner-web-zh.png` and `docs/banner-web-en.png`. The updated headless browser check verifies the semantic decorative canvas and bilingual banner text. `npm run test:ui`, `npm run test:i18n`, `npm run test:headless`, and `npm run smoke` passed. The smoke gate confirms the frozen P1/P2 baselines remain **513.3026 HU** and **741.0932 HU**.

## UI round: Flow-Image rename, copy change, and five-card restructure

Three user decisions were applied in one UI round, with a red-first suite (`test/ui-cards.test.js`, initially failing on the absent `shared/ui-cards.mjs`) and an updated headless gate.

**Item 1 — copy change.** "research prototype not for clinical use" became "research prototype, for clinical reference only" (zh: 研究原型 仅供临床参考) everywhere it appears: the header status (`app.status`), the footer (`footer.text`), the P6 liver estimate note, and the README research-only statement. The old wording is asserted absent in both locales.

**Item 2 — rename Flowline → Flow-Image (zh: 流体成像).** Applied to all user-visible strings: `app.title`, `app.brandName`, `app.brandSub`, `footer.text`, `mp.title`, the Mini Program `navigationBarTitleText`, the README heading, and the Mini Program README heading. Repo paths, git history, the container image name `flowline-cfd:p5`, the `flowline.locale` storage key, and the `flowline-evidence-*` download names are deliberately **not** renamed because they are not user-visible (or are load-bearing identifiers).

**Item 3 — five breadcrumb cards.** The long calculation page is now five cards, one pane visible at a time. The structure is defined once in `shared/ui-cards.mjs` so the Mini Program frontend can import the same card list instead of forking it:

| # | Card | Panels |
|---:|---|---|
| 1 | home | workbench + methods |
| 2 | imaging | image-quality SNR table **and** the same-concentration multi-condition curves, side by side (`split: true`) |
| 3 | quality | P2 computational quality check |
| 4 | cfd | P5 + P6 combined |
| 5 | protocol | P3 protocol search + Test Bolus calibration + evidence export |

Invariants enforced by `test/ui-cards.test.js`: exactly five cards, contiguous indices, unique ids, the default card is home, every panel belongs to exactly one card (no number is shown twice and none is dropped), the imaging card is the side-by-side pairing, and `nextCardId` wraps in both directions. Every card title/hint/guide key exists in both locales. The nav is sticky, keyboard-navigable with wrapping left/right arrows, and at phone width the breadcrumbs scroll on one line instead of wrapping to a tall stack, so the structure is reusable for the WeChat Mini Program frontend.

**Small text.** Each pane carries a collapsible "what this page shows and how to read it" explanation. Load-bearing facts (the pressure gate and method limits, the P2/P3 boundary, the P5/P6 provenance and research-only label) moved **inside** those collapsible explanations or the evidence export, rather than standing as free-standing rule text in the page body.

- **Test:** `test/ui-cards.test.js` (7 cases) plus the updated headless gate, which now asserts the five crumbs, one-visible-pane, breadcrumb click and keyboard wrap, the imaging split, the new product name, and the new copy in both locales. `npm run verify` green twice; P1/P2 baselines 513.3026 and 741.0932 HU unchanged. Fresh screenshots: `docs/ui-cards-zh.png`, `docs/ui-cards-en.png`.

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
| Self-hosted app fonts | `npm run test:fonts` | no Google Fonts URL in the app stylesheet, exact DM Sans / IBM Plex Mono family-and-weight contract, checked-in local WOFF2 assets |
| P1 imaging/coupling | `npm run test:p1` | virtual-HU contract, local-mixing + surrogate seam, differential vs 0D-only, transport properties |
| P2 cleaning/variable-property/pulsatile | `npm run test:p2` | mesh-quality receipt (contract C), STL cleaning pipeline, dirty-STL regression, variable-property transport, stratification, pulsatile differential, nozzle anchor, BodyDonor contract, P2 pipeline |
| P3 surrogate/inverse/calibration | `npm run test:p3` | 0D regression surrogate (TEC peak ≤10%, inference <100 ms), inverse optimization (surrogate diagnostics + canonical full 0D lattice decision), Test Bolus calibration, FNO + residual U-Net 3D field surrogate, discrete OEM acquisition protocols, P3 pipeline |
| Calibration, imaging, published TEC | `npm run test:p4` | versioned source/date records, explicit placeholders, CT type → discrete energy hierarchy, split EID types, categorical acquisition modes, CCTA/CTPA TEC reference gates |
| P5 containerized CFD | `npm run test:p5` | container contract (pinned arm64 image, one-command build), straight-tube mesh receipt, solver convergence, AIF coupling alignment, two-run reproducibility, real-field training seam, property + differential checks |
| P6 0D and local-3D calibration | `npm run test:p6` | three-case receipt promotion per bifurcation class, calibrated-carotid head-neck 0D path, identity-kernel baseline differential, non-negative target transport, stenosis and blocked-liver guards |
| P7 catalog / ladder / scope / citations / safety / metrics | `npm run test:p7` | operator contrast table against the EU SmPC main values (conflicts registered, never overwritten), 10 kVp EID ladder and every step addressable, scenario-scoped local-validation panels (page **and** evidence export), superscript citation mechanism, advisory injection-safety indicators, ten home metrics |
| Headless render | `npm run test:headless` | real Chrome: locale toggle switches UI to English and back (including the P6 panel) |
| End-to-end smoke | `npm run smoke` | CCTA and CTPA curve generation + pressure gate + P1 chain + cross-vendor demo + case library + P2 chain + P3 chain |
| Flow-image invariants | `npm run test:invariants` | Cartesian patient × contrast-agent × temperature × catheter × rate × imaging × scenario mass/determinism, pressure, temperature, HU/provenance, safety, liver and canonical two-search agreement |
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

## P5 verify-loop record (containerized 3D CFD second compute layer)

1. **Red:** `test/p5-cfd.test.js` was written before `shared/cfd-reference.mjs` existed, so it failed with `ERR_MODULE_NOT_FOUND`. It pins the container contract, the contract C mesh gate, solver convergence, AIF coupling alignment, two-run reproducibility, the real-field training seam, and the frozen P1/P2 baselines.
2. **Green:** implemented `shared/cfd-reference.mjs` plus the `container/p5/` OpenFOAM stack.
3. **Strengthen:** added `test/p5-property.test.js` (finite/non-negative fields, passive transport cannot amplify) and `test/p5-differential.test.js` (a time shift fails coupling while a rerun does not; the outlet peak tracks the inlet AIF timing).
4. **Container corrections found by building:** (a) `docker buildx build --platform` is unavailable in this Docker CLI — switched to `docker build --platform`; (b) `pip install pyvista` was refused by PEP 668 `externally-managed-environment` — moved to a venv; (c) `pyvista==0.44.2` requires `vtk<9.4.0`, which has no arm64 wheel — pinned `pyvista==0.46.4`; (d) the image's environment hook is `/openfoam/bash.rc`, not the Debian path.

### P5 deliverables and numbers

- **Container stack:** `flowline-cfd:p5` built from `opencfd/openfoam-default:2412` (official OpenFOAM Foundation image). The 2412 manifest publishes **linux/arm64**, so the stack runs **natively on Apple Silicon with no amd64/QEMU emulation**. One command: `npm run cfd:build`; one run: `npm run cfd:run`.
- **Meshing choice (justified):** OpenFOAM **blockMesh** for the structured straight tube, with **PyVista** owning the portable surface artifact. Rationale: for a simple reference geometry, blockMesh is more reproducible and yields a direct cell-quality receipt, whereas snappyHexMesh surface reconstruction adds a stochastic refinement step whose receipt is harder to gate. VMTK is reserved for centerline extraction on patient-derived geometry, which is out of scope this round.
- **Reference case:** straight tube (3 mm radius, 40 mm; 12×12×60 hex blocks = **8640 cells**) → blockMesh → checkMesh → **icoFoam** with the transient `scalarTransport` function object (contrast), coupled to the 0D AIF through an inlet `uniformFixedValue` table. The steady `scalarTransportFoam` was rejected because it cannot represent a time-varying bolus. Bifurcation is **not** run: it stays a later goal until this straight-tube gate is reported green.
- **Real OpenFOAM run (committed):** after the saturated-TBW transport change, two independent container runs were regenerated and promoted to `container/p5/reference-run/` and `container/p5/reference-run-2/`. Both report negative volume 0, `Mesh OK`, `reachedEndTime: true`, and outlet TEC peak **17.905882267 mg/mL at 14.867 s**. The 0D inlet AIF peak is **17.918890 mgI/mL at 14.5 s**, so the coupling error is **0.367 s** (gate 2 s) and amplitude error is **0.072590%** (gate 1%). The two-run TEC CSV files are byte-identical; final residual is **5.455544434e-11**, and solver times were **380.78 s** and **387.82 s** on native arm64.
- **Receipt bugs fixed on the way to the real run:** `write_receipts.py` failed three times on parsing — a `float()` call on regex tuples, a captured sentence-ending period in `Min volume = 1.66666665e-10.`, and a non-orthogonality pattern that didn't match checkMesh's `Mesh non-orthogonality Max: 0` line. Each was caught by the failed run and corrected, then the case was re-run.
- **Units check:** checkMesh's `Min volume` is in m³ (1.6667e-10 m³ = 0.1667 mm³, which equals the true 0.5 × 0.5 × 0.6667 mm cell volume). The receipt records both `minVolumeM3` and `minVolumeMm3`.
- **Browser-safety fix:** the shared contract module first imported `node:fs`, which broke the browser app module at load (`app module did not initialize`). The module is now pure: Node reads the committed artifacts through `shared/cfd-reference-node.mjs`, and the browser fetches copies from `web/p5/`.
- **Acceptance gates:** one-command container run; two runs agree on peak HU within **1%**; real-CFD TEC time-to-peak within **2 s** of the 0D curve; `npm run verify` green twice; re-pinned P1/P2 baselines **573.4045 / 701.6541 HU**.
- **Mesh-quality receipt:** aligned with P2 contract C; **negative volume hard gate = 0**; the cleaning regression success rate stays **≥ 90%** (currently 12/12 = 100%).
- **Real-field surrogate seam:** `fieldSurrogateTrainingSeam()` ingests the straight-tube CFD receipt as a real-field dataset and reports the **analytic-field-trained vs CFD-field-trained peak error** comparison. The status is deliberately `training_seam_only`: one straight-tube case enables ingestion and comparison but is **not** sufficient to claim retraining of the multi-family FNO/U-Net.

### P5 hardening pass (code-review follow-up)

- **Solver gate is no longer satisfiable by absence:** the real path requires a finite `solver.finalResidual` (it throws rather than substituting the acceptance limit), `converged` is the residual criterion **and** end-time, and `iterations` is the receipt's real `timeSteps` (65000), not the TEC sample count. A missing or zero step count fails the gate.
- **Mesh gate reads every metric:** `nonManifoldEdgeCount` and `maxNonOrthogonalityDeg` come from the checkMesh receipt; a missing metric is `undefined` and fails the gate rather than reading as a perfect zero.
- **Coupling gate is no longer tautological:** the committed inlet `inlet-aif.table` is parsed and compared against the CCTA 0D AIF; the peak-time offset is derived from that comparison instead of a hard-coded `0`, and an unverified table fails the gate.
- **`cfd:run` no longer overwrites evidence:** it writes to `.pi/workspace/p5/openfoam-out`; the committed receipts under `container/p5/reference-run*/` are promoted from a verified run.
- **Fixture path is labeled in the UI:** when the committed receipt is absent, the P5 panel shows an explicit fixture label instead of the gate figures, and the app awaits the artifact fetch before its first render.

## SNR / noise assessment (imaging quality)

- **Why:** low-kVp EID-CT raises iodine attenuation **and** quantum noise through its energy-integrating scintillator chain, so HU alone is not a protocol recommendation.
- **Module:** `shared/image-quality.mjs` (`image-quality-v1`). Noise is estimated as `BASE_NOISE_HU × noisePenalty / attenuation` (base 18 HU), CNR as `|peakHu − backgroundHu| / noiseHu`, and each anatomy window (`ccta`, `ctpa`) carries a target HU, a CNR minimum, and a noise ceiling.
- **Numbers (CCTA, 70 kg):** EID wide-detector 80 kVp → **26.1 HU** estimated noise, CNR 21.4; PCCT CdTe 70 keV → **20.2 HU**, CNR 23.0. The 40–50 keV PCCT conditions correctly fail the noise ceiling.
- **Ranking:** `rankImagingConditions()` scores every registered condition (64) for the current concentration and window and marks suitable/not-suitable. It never changes the user's selection automatically.
- **Boundary:** noise is a **model estimate, not a dose measurement**; ranking is within this model only and is **not clinical advice**. The panel says so in both locales.
- **Test:** `test/image-quality.test.js` (6 cases) pins the low-kVp noise ordering, the body-size effect, the per-window gates, full-condition ranking, and the 5 mL dose rule.

## P6 protocol refinement: 1 mL dose control and 0D-first architecture

- Contrast volume is stepped in **1 mL** increments. `CONTRAST_VOLUME_STEP_ML = 1`; the UI accepts 20–90 mL in 1 mL steps and validates the shared contract before simulation. The authoritative 0D inverse grid also searches 20–90 mL in 1 mL steps. The internal 12 mL test-bolus reference remains a distinct fit input.
- The four-compartment **0D** model remains the only protocol inverse-search and time-density-curve path. OpenFOAM 3D runs are P1 field-validation and display evidence only; they are never launched from `optimizeProtocol()`. Broad CFD retraining needs an accumulated multi-thousand-case corpus and is out of scope.
- Safety is unchanged for every scenario: L1 Hagen–Poiseuille plus local losses, saline Blasius branch where applicable, and the 300 psi hard cutoff.

## P6 bifurcation calibration receipt

Nine real idealized structured 3D OpenFOAM T-bifurcation cases were run in `flowline-cfd:p5` and promoted under `container/p5/bifurcation-calibration/`. Each receipt records a 960-cell 3D mesh, zero negative volumes, `Mesh OK`, finite final residual, end-time completion, outlet TEC peaks and observed flow split. The promotion gate refuses a missing or invalid receipt.

| Class | Cases | Mean left split | Mean delay | Extra dispersion | Peak retention |
|---|---:|---:|---:|---:|---:|
| Carotid head-neck | symmetric, ICA-dominant, ECA-dominant | 0.5000 | 0.3747 s | 0.0057 s | 0.9998 |
| Aortoiliac abdominal | symmetric, left-dominant, right-dominant | 0.5000 | 0.2667 s | 0.0020 s | 0.9999 |
| Coronary CCTA | symmetric, side-branch 30, side-branch 50 | 0.5082 | 0.4647 s | 0.0155 s | 0.9996 |

`shared/bifurcation-calibration-node.mjs` validates and aggregates the receipts; `scripts/promote-bifurcation-calibrations.mjs` produces the committed browser-safe registry. The carotid kernel now feeds the head-neck 0D target curve. CCTA remains identity in the P0 inverse path, preserving the frozen CCTA/CTPA baselines; its coronary receipt is P1 validation/display evidence only.

## P6 liver CTA split: injection protocol enabled, parenchyma prediction gated

Liver CTA is no longer a whole-scenario block. It is split into two precisely scoped parts.

**Part 1 — injection protocol (enabled).** Rate, volume, saline flush, pressure drop, the 300 psi hard cutoff and extravasation risk run on the same L1 Hagen–Poiseuille plus local-loss path as aorta and head-neck, and do **not** depend on the liver dual input. `test/p6-liver-dual-input.test.js` pins this: a scenario with no dual-input block and the identical protocol produces byte-identical injection numbers, while only the ROI curve differs. The UI scenario option is enabled and the panel shows the injection protocol as available.

**Part 2 — L4 liver-bed enhancement prediction (gated literature estimate).** `shared/liver-dual-input.mjs` holds the minimal dual-input form — two input chains plus a weighting, no 1D arterial tree and no new compartment:

- HA chain `C_HA(t) = AIF_aorta ⊛ k_HA`, delay 3.0 s (range 2–4 s), smaller mean transit time (σ 0.9 s, retention 0.92).
- PV chain `C_PV(t) = AIF_aorta ⊛ k_splanchnic ⊛ k_PV`, merged into one equivalent kernel `k_PV_eff`: additional splanchnic transit 10.0 s (range 8–15 s, d_PV = 13.0 s) with clearly wider dispersion (σ 3.5 s) and retention 0.736.
- Parenchyma `C_liver(t) = w_HA·C_HA + w_PV·C_PV`, w_HA 0.22, w_PV 0.78 (ranges 0.20–0.25 / 0.75–0.80).
- The hepatic-artery ROI reads `C_HA`; the portal-phase parenchyma ROI reads `C_liver`; the arterial-phase parenchyma reads `C_liver` restricted to the early window in which the weighted arterial chain still dominates (data-driven dominance split, so no fixed clinical clock is imposed).

**Literature anchors** are recorded with provenance in `LIVER_LITERATURE_ANCHORS` and are all labeled `literature_estimate`, `locallyValidated: false`:

| Anchor | Claim | Source |
|---|---|---|
| `ha_pv_split` | 25% hepatic artery / 75% portal vein | Keiding 2012, *JNM* 53(3):425–433, doi 10.2967/jnumed.111.100214 (PMID 22323781); fHA 0.25 |
| `compartment_flow_ratio` | HA 7.5 mL/s, PV 23.8 mL/s (~24/76 implied) | Sahbaee et al. 2016, *J Med Imaging* 3(1):013501, doi 10.1117/1.JMI.3.1.013501 (PMID 26835498, PMC4720919), Table 1 |
| `portal_delay` | portal inflow opacifies ~10 s after the arterial phase | Desser 2009, *Semin Ultrasound CT MR* 30(5):408–417 (PMID 19842565); ECR 2015 EPOS C-2519 |
| `portal_dispersion` | PV curve delayed and dispersed vs HA; sinusoid dilution ~3:1 | Keiding 2012; Desser 2009 |
| `parenchyma_magnitude` | simulated 46.62 ± 4.3 HU vs empiric 46.32 ± 11.9 HU; 89% (25/28) ≥ 40 HU | Schoeber et al. 2004, *Eur J Radiol* 51(1):19–26 (PMID 15186880) |
| `bae_compartment_model` | dual-supply compartmental model | PMC4720919 = Sahbaee 2016 |
| `unsourced_parameters` | no source states a numeric HA delay or PV MTT/σ | retrieval note |

Retrieval correction recorded: PMC4720919 is Sahbaee et al. 2016, and it carries the compartment table and the flow ratio but **no** numeric delays, MTTs or PS and **no** dual-input convolution (it uses Fick's-law ODEs). It is cited for the compartment table only, not as the source of the delay parameters.

**Acceptance gates** (`evaluateLiverDualInputGates`, pure function of the curves): weights sum to 1; delay ordering d_HA < d_PV; arterial-phase peak earlier than portal-phase peak; magnitude consistent with the published curves (portal-phase parenchyma peak above the arterial-phase peak and within the 0.35–0.85 band of the aortic input). The default liver protocol passes all four (arterial-phase peak 20.0 s / 6.25 mgI/mL; portal-phase peak 28.25 s / 9.52 mgI/mL; portal-phase fraction of aortic 0.593). Passing the gates **never** upgrades the label: the result stays `provenanceClass: "literature_estimate"`, `locallyValidated: false`, and the UI states precisely that the injection protocol is enabled and the parenchyma enhancement prediction is gated.

- **Test:** `test/p6-liver-dual-input.test.js` (16 cases): the block is gone; the injection protocol runs on the hard gate and is dual-input-independent; the inverse search is pressure-feasible; the dual-input shape, ranges, delay ordering and dispersion ordering hold; every anchor is sourced and unvalidated; the gates pass and are a pure function of the curves; the arterial-phase parenchyma is a genuine mix of both chains; non-negativity/finiteness property; the CCTA/CTPA frozen baselines are unchanged (dual input is `null` for them); determinism.

## P6 stenosis and new-scenario boundary

- ROI-average stenosis kernels cover 30–49%, 50–69% and 70–99%. Each has an explicit delay, extra dispersion and attenuation. The output reports distal target sufficiency, delayed peak, qualitative uniform/heterogeneous downstream filling and low/moderate/high pseudo-filling-defect risk.
- This transport assessment **does not calculate CT-FFR** and must not be presented as a CT-FFR solver.
- Head-neck CTA uses the calibrated carotid transfer kernel. Its supplied anchor is common-carotid/MCA 300–420 HU, trigger 90–150 HU, with 120 HU preferred. The inverse proposal remains pressure-gated.
- Abdominal liver CTA is split: the injection protocol is enabled on the hard pressure gate, and the liver-bed enhancement prediction is a gated literature estimate (see the liver CTA split section above). No parameter claims local validation.

## P6 image-quality literature anchor and 4D-flow provenance

- `cal-pcct-cdte-40-2026.2` is a **condition-specific literature estimate**, not a universal energy formula: CdTe PCD-CT CCTA phantom/patient context, 40 keV VMI, the study's QIR/dose conditions. Sartoretti et al., *BJR* 2023, PMID 36633005, DOI `10.1259/bjr.20220466`, reported 69% higher phantom noise from 70 keV QIR-4 to 40 keV QIR-off; 40 keV QIR-4 CNR 46.1 ± 1.8 and vessel attenuation 1098 ± 14 HU. The registry pins noise penalty 1.69 only for that record.
- Supporting Fourier assessment: Kawashima et al., DOI `10.1007/s13246-024-01499-6`, PMID **39658761**, measured NPS/TTF and 25.7–39.9% higher detectability at 40 keV under its PCD-CT phantom dose/iodine conditions. PMID 38560586 is unrelated and is explicitly not used.
- `shared/four-d-flow-anchors.mjs` records published 4D-flow inlet waveform and outlet distribution anchors with provenance and limitations. It creates no solver and does not silently change default 0D or 3D boundaries.

## P7 verify-loop record (catalog, ladder, scenario scope, citations, safety, metrics)

1. **Red:** six suites were written before their modules existed, so each failed with `ERR_MODULE_NOT_FOUND`: `test/p7-contrast-catalog.test.js` (10), `test/p7-injection-safety.test.js` (9), `test/p7-imaging-ladder.test.js` (6), `test/p7-scenario-scope.test.js` (8), `test/p7-citations.test.js` (7), `test/p7-home-metrics.test.js` (5). Together they pin the six decisions below.
2. **Green:** implemented `shared/contrast-catalog.mjs`, `shared/injection-safety.mjs`, `shared/scenario-validation.mjs`, `shared/citations.mjs`, and `shared/home-metrics.mjs`; changed `ENERGY_LADDERS.eid` in `shared/spectrum.mjs`; extended `shared/zero-d.mjs`; rewired `web/app.mjs`, `web/index.html`, and `web/styles.css`.
3. **Corrections found by the tests:** (a) the home-metric SNR assertion pinned the **raw** `imageQuality.cnr`, and a display round-to-1-digit made it 23 vs 22.981 — the rounding was removed so the surfaced value is the computed one; (b) `imageQualitySection` threw `Cannot read properties of null (reading 'noiseHu')` when only a ranking (no assessment) was supplied — the assessment-derived rows are now conditional; (c) the headless liver-panel check failed because `renderLiverPanel` only set `innerHTML` and never cleared `.hidden`; (d) the synthetic scenario change did not fire because `new Event("change")` does not bubble to the `#controls` delegate — it is dispatched with `{ bubbles: true }`; (e) the reference list stayed visible under CCTA, where nothing cites it — `renderReferenceList(visible)` now hides it when no citing panel is shown; (f) the catalog row count assertion expected ≥18 while the catalog holds 16 (8 original + 8 added).

### P7 item 1 — operator contrast table against the EU SmPC main values

`shared/contrast-catalog.mjs` (`contrast-catalog-v2`) records the operator's 15-row table (generic name, viscosity at 37 °C, osmolality) with per-cell provenance from `CELL_PROVENANCE` (`eu_smpc`, `us_fda`, `operator_table`, `unverified`). Generic→brand mapping: Iopromide Ultravist, Iohexol Omnipaque, Iodixanol Visipaque, Iopamidol Isovue, Iomeprol Iomeron, Iotribidol Xenetix, Ioversol Optiray. Eight concentrations were added (`visipaque_270` among them, with both density endpoints); every populated cell carries a provenance label and `runnable` matches density availability. **No cell is silently overwritten:** where the operator table disagrees with the EU main value the conflict is registered in `CATALOG_CONFLICTS` and the EU value is kept — Ultravist 300 osmolality 590 vs 586; Omnipaque 300 6.1/640 vs 6.3/672; Omnipaque 350 10.6/780 vs 10.4/844; Visipaque 270 viscosity 5.8 vs 6.3; Visipaque 320 11.4 vs 11.8; Iomeron 300 4.5/521 vs 4.7/600; Iomeron 400 12.6/726 vs 13.6/900. The UI catalog panel shows all 16 rows with a provenance column, a conflict column, and an explicit added-this-round badge (`catalog.newBadge`) on the eight added concentrations, plus an added-this-round summary figure — so an added concentration is exposed rather than left for a reader to diff against the previous catalog by hand.

### P7 catalog gapfill — manufacturer-stated cells and labelled estimates

The 2026-12-06 scoped gapfill adds only the manufacturer-stated cells within the 300–400 mg I/mL X-ray rows and MR reference rows. `test/p7-catalog-gapfill.test.js` was written red-first and is part of `npm run test:p7` (9 cases). `shared/zero-d.mjs` now records Iopamiro EU SmPC density for Isovue 300 (**1.335 @20°C / 1.328 @37°C**) and 370 (**1.415 / 1.405**); both are selectable at the two verified anchors. The Isovue 300 US FDA specific gravity **1.339 @37°C** remains a labelled substitute input and is never converted into density.

IOMERVU's FDA label supplies the US-only density @20°C cells: Iomeron 300 **1.334**, 350 **1.390**, and 400 **1.446 g/mL**. Their density @37°C cells remain `null`, so none becomes runnable by interpolation. The same no-fabrication rule preserves null density cells wherever the report found no manufacturer statement, and this round does not touch any low-concentration appendix row.

Optiray 300/320/350 osmolality is now EU-primary at **645 / 700 / 780 mOsm/kg**; the US label values **651 / 702 / 792** stay beside them through `CATALOG_CONFLICTS`. The catalog keeps per-cell regulatory provenance plus exact source receipts for all newly filled values. `CATALOG_DIFFERENCES` separately records D9 (Isovue 300 EU density 1.328 vs US specific gravity 1.339 at 37°C) and D10 (the Guerbet brochure's 25°C Optiray viscosities mislabelled as 20°C); neither registry rewrites a primary value.

MR remains a reference table rather than a runnable iodine 0D agent. `MR_REFERENCE_AGENTS.magnevist` records UK SmPC osmolarity **1440 mOsm/L @37°C** and its source. `DERIVED_OSMOLARITY_ESTIMATES` holds Isovue 300 ≈**440**, Isovue 370 ≈**516**, and Dotarem ≈**1077 mOsm/L**, each explicitly `derived: true`, with the stated water-fraction method and **±5%** tolerance. These estimates are never stored in a measured osmolality cell or presented as manufacturer data; the SmPC atm field is not passed through van't Hoff because π/RT yields osmolality rather than osmolarity.

**Verification:** `npm run test:p7` passed **54** cases. `npm run verify` passed twice before the documentation-only finalization; its P1/P2 baseline assertions stayed **513.3026 / 741.0932 HU**. The real headless Chrome page rendered 16 catalog rows, exposed Isovue 300 as selectable, and logged no console warnings or errors. Fresh Chinese full-page capture: `docs/catalog-gapfill-zh.png`. The frozen P1/P2 baselines remain **513.3026 / 741.0932 HU**.

### P7 item 2 — EID tube voltage in 10 kVp steps

`ENERGY_LADDERS.eid` is now `[70, 80, 90, 100, 110, 120, 130, 140]` (was 70/80/100/120/140). Every step is addressable as its own imaging condition (`eid_wide_detector_<kVp>`); 95 kVp is not. The calibration registry grows to **64** conditions (16 EID records + the PCCT set), the new EID conditions stay explicit illustrative placeholders, and the SNR ranking and the evidence SNR table cover all 64.

### P7 item 3 — 0D scenarios decoupled from the 3D local-validation panels

`shared/scenario-validation.mjs` (`local-validation-panels-v1`) declares, per scenario, exactly which local-validation evidence its injection site has. `validationPanelsFor()` derives the ordered panel list from those flags:

| Scenario | Panels |
|---|---|
| `ccta` | `p5`, `p6-bifurcation`, `p6-stenosis` |
| `ctpa` | `p5` |
| `head_neck_cta` | `p5`, `p6-bifurcation` (carotid family) |
| `abdominal_liver_cta` | `p5`, `p6-liver` |

Liver dual-input and liver-bed enhancement appear **only** under liver CTA; non-liver validation (coronary/carotid bifurcation, stenosis grades) never appears under liver CTA; each non-liver scenario shows only its own bifurcation family. The straight-tube CFD receipt (`p5`) is scenario-independent reference evidence and stays available everywhere. An unknown scenario yields no panels rather than a default. **The evidence export carries the same scoping:** `p6Section` emits the bifurcation rows only for a bifurcating scenario, the stenosis rows only where stenosis grades apply, and the liver rows only under liver CTA; CTPA — which has no local-validation evidence — emits **no** `p6` section at all rather than an empty one that would read as "validated, nothing to show".

### P7 item 4 — citations for the liver-bed enhancement prediction

`shared/citations.mjs` (`citations-v1`) holds the three liver anchors — `keiding2012` (Keiding, *J Nucl Med* 2012;53(3):425–433, doi 10.2967/jnumed.111.100214 — 25% HA / 75% PV), `schober2004` (Schoeber, *Eur J Radiol* 2004;51(1):19–26 — simulated vs empiric liver enhancement), `sahbaee2016` (Sahbaee, *J Med Imaging* 2016;3(1):013501, PMC4720919 — compartment table) — each `provenanceClass: "literature_estimate"`, `locallyValidated: false`. `citationMarker(id)` resolves a reference to its index in the list, `renderCitationMarker()` renders `<sup class="cite">1</sup>` (grouped: `<sup class="cite">1,3</sup>`), and an unknown id is dropped rather than rendered as `NaN`. The mechanism is reusable: any panel cites by id, and the reference list renders once. The liver panel carries `1,2,3`; the reference list is localized in both locales and is hidden when no visible panel cites it. The citations also travel with the estimate in the evidence export.

### P7 item 5 — injection-safety indicators in the inverse calculation

`shared/injection-safety.mjs` (`injection-safety-v1`) is built on the same L1 path (Hagen–Poiseuille friction + local loss `Kρv²/2` + the saline Blasius branch + the hard `PRESSURE_LIMIT_PSI = 300`). `assessInjectionSafety()` returns the cannula gauge vs the planned rate, the needle-tip dynamic pressure, the pressure margin to the limit, the extravasation-risk flags, and a `riskLevel` — always with `advisory: true`, `isDiagnosis: false`.

- **BD Venflon rated maxima** (`GAUGE_RATINGS`): 22G 4.5 mL/s (3.0 above 11.8 cP), 20G 9.0 (6.0), 18G 13.0 (9.0), at a 325 psi device rating. **The 325 psi device rating and the engine's 300 psi cutoff are both recorded and deliberately not reconciled** — they are different claims from different sources.
- **ACR guidance** (`ACR_GUIDANCE`): 20G or larger preferred for ≥3 mL/s; 22G may tolerate up to 5 mL/s; peripheral hand/wrist no more than 1.5 mL/s; antecubital site preferred; extravasation 0.1–1.2% of power injections.
- **Prospective iomeprol 400 complication rates** (`IOMEPROL_400_COMPLICATION_RATES`): 22G 1.48% at 1–3.5 mL/s, 20G 0.81% at 1.5–5, 18G 0.26% at 2–6.
- **Flags:** `rate_exceeds_gauge_rating` (high), `pressure_limit_reached` (high), `high_viscosity` (moderate, above 11.8 cP), `high_volume` (moderate, above 80 mL). A 24G cannula has no rating and flags any powered rate. The default protocol is low risk; a 22G at 6 mL/s is high risk.
- The inverse calculation carries the indicators on every candidate, and the optimizer breaks ties toward the safer candidate (`riskLevel` rank, then total iodine) so a high-risk protocol is never preferred when a safe one meets the target.

### P7 item 6 — ten home sidebar metrics

`shared/home-metrics.mjs` (`home-metrics-v1`) fixes the sidebar order: `roiPeak`, `timeToPeak`, `targetWindow`, `totalIodine`, `effectiveRate`, `systemPressure`, `cnrProxy`, `snr`, `injectionSafety`, `coCbv` — eight existing metrics plus **SNR** (surfaced from the image-quality module, the raw computed `cnr`) and **injection safety** (the advisory `riskLevel`). Every metric resolves to a label and a value; a missing image-quality assessment degrades to `null` rather than throwing.

- **Tests:** `npm run test:p7` (45 cases across the six suites). `test/headless.test.js` additionally drives the real page: the EID slider exposes 8 steps (70–140), the SNR table holds 64 rows, the home sidebar renders ten metrics including the SNR and injection-safety labels, the safety panel shows ≥6 figures, the catalog holds 16 rows with the eight added concentrations carrying an added-this-round badge, and the scenario-scope block asserts CCTA hides the liver panel and the reference list while showing the bifurcation panel with ≥3 figures, and liver CTA shows the liver panel with ≥1 `<sup class="cite">` and a reference list of ≥3 entries. `npm run verify` green twice; P1/P2 baselines **513.3026 / 741.0932 HU** unchanged. Screenshots: `docs/p7-home-zh.png`, `docs/p7-home-en.png`, `docs/p7-liver-zh.png`, `docs/p7-cfd-zh.png`, `docs/p7-home-phone-zh.png`.

## Clinical readability pass and evidence export

The page carried a large amount of engineering detail in its body. The pass converges that detail into one downloadable document and folds the per-row tables, so a clinician reads conclusions first and takes the raw numbers with them.

- **Module:** `shared/evidence-export.mjs` (`evidence-export-v2`). `buildEvidenceBundle()` normalizes the current computation into labeled sections plus data tables; `toEvidenceJson`, `toEvidenceMarkdown`, and `toEvidenceCsv` render the **same numbers** in three formats. JSON keeps the structure, Markdown reads as a report, CSV is a long-format `section,item,value,unit,note` table that opens in a spreadsheet.
- **Content:** study/imaging condition, patient and circulation, injection protocol (including the advisory injection-safety indicators), this calculation's results, the full SNR condition table (all 64), the P1 four-condition comparison, the P2 defect-regression set, the P3 inverse/field/acquisition tables, the P5 CFD receipt, the scenario-scoped local-validation section (bifurcation/stenosis under CCTA, carotid under head-neck, the liver estimate with its citations under liver CTA, and none under CTPA), and every panel's scope boundary.
- **Determinism:** the same inputs plus a fixed timestamp produce byte-identical output (`test/evidence-export.test.js`).
- **Download names:** `flowline-evidence-<scenario>-<YYYYMMDD-HHMMSS>.<json|md|csv>`.
- **Folding:** unsuitable SNR conditions collapse behind a count-labeled toggle, and the P1/P2/P3 detail tables sit inside native `<details>` folds that start closed. The page body therefore shows the verdicts, not the long tables.
- **Copy:** the P2 panel heading and cleaning heading were reworded in both locales (the literal "Mesh and flow checks" / "STL cleaning and mesh-quality receipt" no longer appear); the P2 boundary now says "pre-solve checks" rather than "deterministic surface and 0D spine".
- **Tests:** `test/evidence-export.test.js` (6 cases) covers bundle coverage, cross-format agreement, format rejection, download naming, bilingual rendering with no unsubstituted placeholder, and the argument guards. `test/headless.test.js` drives the real buttons: it asserts the folded rows start hidden and the toggle reveals them, the CSV button downloads and reports the file, and every detail fold starts closed.

## i18n record

- **Dictionary:** `shared/i18n.mjs` — platform-neutral ESM so the web app and the Mini Program scaffold can import the same strings.
- **Locales:** `zh` (default) and `en`; both define an identical key set (**422 keys each**; enforced by the missing-key gate).
- **Default:** `zh`, overridable by `localStorage["flowline.locale"]`; the persisted value is validated against the registered locales and falls back to the default.
- **Coverage:** every user-visible web string, including the hero, all control labels and option text, chart axis/ticks/target/peak labels, all metric labels and helpers, the variable-property strip, the candidate panel, the three method cards, the SNR panel, the footer, and the `aria-label` values, resolves through the dictionary. No hardcoded user-visible string remains in `web/`.
- **Copy pass:** long UI strings were shortened across both locales, and the clinical-copy separator gate (no comma, full-width comma, or middle dot) is enforced. The CO/CBV metric helper uses a short source label and an integer volume so it no longer overflows its box.
- **Preserved unchanged:** the research-only labels, the calibration placeholder note, and all physics/numeric behavior. The headless check confirms the peak metric still renders as a plain `<number> HU` value in English.
- **Reusable strings:** Mini Program strings (`mp.*`) are included in the same dictionary so the scaffold can adopt them without a fork.

## Headless render gate

`test/headless.test.js` launches `Google Chrome --headless=new` with a temporary profile, serves the app from an ephemeral local port, and drives it over the DevTools Protocol (raw WebSocket, no browser-automation dependency). It asserts:

1. Default locale is `zh` with `document.documentElement.lang === "zh-CN"` and the Chinese research-only status text.
2. Clicking the visible `En` toggle sets locale `en`, switches `<html lang>` to `en`, renders `"Enhancement over time"`, and shows the English research-only text.
3. The chart/ROI label and the peak metric re-render in English while the numeric value is unchanged.
4. The independent energy control is a discrete slider: PCCT exposes 16 steps (40–190 keV) and EID exposes 8 steps (70–140 kVp in 10 kVp increments). The CT selector contains all five types, including PCCT-CdZnTe.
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
- `shared/cfd-reference.mjs` / `container/p5/` → `test/p5-cfd.test.js`, `test/p5-property.test.js`, `test/p5-differential.test.js`, and the P5 branch of the smoke gate. The container must stay pinned to `opencfd/openfoam-default:2412` at `linux/arm64`; the negative-volume hard gate must stay 0; the two-run peak-HU difference must stay within 1%; the CFD-to-0D peak-time error must stay within 2 s; the field-surrogate seam must stay labeled `training_seam_only`; the real receipt must carry a finite residual and real time steps; and the committed inlet table must match the CCTA 0D AIF.
- `shared/image-quality.mjs` (SNR / noise) → `test/image-quality.test.js`; low-kVp EID-CT noise must exceed the 120 kVp reference, every registered condition must be scored, and the boundary must stay marked a model estimate.
- `shared/transfer-kernels.mjs` / `container/p5/bifurcation-calibration/` → `npm run test:p6`; every promoted class needs its complete receipt set with zero negative volume, mesh/solver/outlet evidence, and no P0 CCTA/CTPA baseline drift. Keep 3D outside `optimizeProtocol()`.
- Contrast-volume stepping → `test/image-quality.test.js`; the 1 mL rule (`CONTRAST_VOLUME_STEP_ML`) must hold at the input boundary and in every inverse grid.
- `shared/contrast-catalog.mjs` / `CONTRAST_AGENTS` → `test/p7-contrast-catalog.test.js`. A new agent or concentration needs a provenance label on every populated cell, `runnable` must match density availability, and the operator table must **never** overwrite an EU SmPC main value — register the conflict in `CATALOG_CONFLICTS` and keep the EU value.
- `ENERGY_LADDERS` / the imaging-condition registry → `test/p7-imaging-ladder.test.js` and `test/imaging-remodel.test.js`; the EID ladder stays 10 kVp steps from 70 to 140, every step must be addressable, and the calibration registry must grow with it.
- `shared/scenario-validation.mjs` / `renderP6Panel` / `p6Section` → `test/p7-scenario-scope.test.js` and the scenario-scope block of the headless gate. The **page and the evidence export must agree**: liver content only under liver CTA, non-liver validation never under liver CTA, each non-liver scenario only its own bifurcation family, `p5` available everywhere, and an unknown scenario yields no panels (not a default).
- `shared/citations.mjs` / any panel that cites a reference → `test/p7-citations.test.js`; every reference stays a `literature_estimate` with `locallyValidated: false`, an unknown id resolves to `null` and is dropped from the render (never `NaN`), the marker indices must match the reference list order, and the sources must travel with the estimate in the evidence export.
- `shared/injection-safety.mjs` → `test/p7-injection-safety.test.js`; the indicators stay `advisory` and `isDiagnosis: false`, the BD Venflon 325 psi device rating and the engine 300 psi cutoff stay **both recorded and unreconciled**, and the inverse must never prefer a high-risk candidate when a safe one meets the target.
- `shared/home-metrics.mjs` / the home sidebar → `test/p7-home-metrics.test.js` and the headless metric block; the registry order must hold, SNR is the raw computed `cnr`, injection safety reports the advisory `riskLevel`, and a missing assessment degrades to `null` rather than throwing.
- Any new or changed user-visible string → add the key to **both** locales in `shared/i18n.mjs`; the missing-key gate fails on a one-sided key, and the headless gate fails on an untranslated `[data-i18n]` node.
- `web/styles.css` / application typography → `npm run test:fonts` plus `npm run test:headless`. Keep the exact DM Sans (optical size 9–40; 400/500/600/700) and IBM Plex Mono (400/500) local-face contract, preserve `--sans` / `--mono` fallbacks, vendor every Unicode subset declared by CSS under `web/vendor/fonts/`, and introduce **no** `fonts.googleapis.com` or `fonts.gstatic.com` request in the Flow-Image app path.
- Locale toggle / persistence → headless render gate (round trip and `localStorage` assertions).
- Mini Program adapter → verify import is still from `shared/zero-d.mjs` and `shared/i18n.mjs`, not a forked calculator or dictionary.

## Weight-scaled LBW and iodine inverse alignment (2026-12-07)

This repair was written red-first in `test/weight-scaling.test.js`. The focused gate verifies LBW strict monotonicity over 40–150 kg for both sexes across representative heights, proportional LBW clamp bounds, the non-decreasing iodine ceiling, preservation of explicit standard-case caps and the 22.2 gI baseline, agent-specific iodine accounting, least-iodine inverse selection, feasibility-first UI protocol selection, and a differential agreement check between the two searches on **both** the UI default path (PCCT) and the EID path.

The first pass of this repair only held under EID 120 with a 350–400 band; the reviewer's rework closed two gaps. (1) The inverse no longer hard-codes an imaging condition: it uses the caller's `imagingId`, falling back to the default input's own condition (PCCT CdTe 70 keV), and the UI passes its selected condition. Its default HU band now comes from the same source as `optimizeProtocol` — the evaluation condition's own band, else target ±25 HU. (2) `DEFAULT_CONSTRAINTS` no longer pins `maxIodineG`, so a bare `solveInverse` call resolves the ceiling from body weight instead of reusing the 70 kg reference 22 gI.

- **LBW:** James 1976 is evaluated as `a·W − b·(W/H)²` (W kg, H cm). It is used while its derivative is positive; when its quadratic turns over, Boer is selected and a monotonicity guard bridges the branch transition over 40–150 kg. The output is clamped to 30–100% of body weight. The default 175 cm male uses James: **56.52 kg** LBW and **847.8 mL** CBV at 70 kg (previous Devine values **70.3 kg** and **1055 mL**). The BSA basis remains available and unchanged.
- **Shared inverse objective:** `optimizeProtocol` and `solveInverse` now select the least total iodine among feasible candidates. Feasibility requires the evaluation condition's declared HU band, or target ±25 HU where it declares no band, the requested platform duration, and the 300 psi pressure gate. `solveInverse` derives iodine from the selected agent's catalog concentration rather than a 0.37 gI/mL literal, and does not stop at the first feasible candidate. Inside the band the inner search ranks toward the band's upper edge, so the greedy walk still reaches the requested plateau duration instead of minimizing the plateau along with the iodine.
- **Weight-scaled ceiling:** when a caller does not supply an explicit cap, the inverse uses `max(22, 0.300 × weightKg)` gI. The 70 kg reference remains 22 gI; standard-case per-case caps and `baselineIodineG = 22.2` are intentionally unchanged. `DEFAULT_CONSTRAINTS` declares only `minPlatformS`, so a bare `solveInverse({ patient })` also resolves the ceiling by weight (70 kg → 22 gI).
- **Frozen anchors re-pinned:** P1 PCCT CdTe 70 keV peak changed **513.3026 → 588.6087 HU**. P2 CTPA (default PCCT CdTe 70 keV) peak changed **741.0932 → 742.5214 HU**. The PCCT CCTA anchor used by the four-condition test changed **834.1167 → 588.6087 HU**; all dependent P2/P3/P5/P6/smoke literals were deliberately updated.
- **P5 coupling receipt:** regenerated with the updated inlet table and OpenFOAM on arm64. The committed-table/live-AIF check is **max absolute difference < 1e-3 mgI/mL**; inlet-table peak offset is **0 s** and CFD outlet time-to-peak error is **0.142 s** (limit 2 s). Mesh remains 8640 cells with zero negative volume; solver completed 65000 steps with final residual 5.452e-11. Two promoted runs are identical for the reproducibility gate. The rework did not touch `shared/zero-d.mjs`, so the 0D AIF and this receipt are unchanged and P5 was not rerun.
- **55/70/90/110 kg comparison (UI default path):** for male 175 cm / 60 y / CCTA / Ultravist 370, PCCT CdTe 70 keV, shared band 325–375 HU (CCTA declares only a 350 HU target, so its band is target ±25 HU), both searches return the same feasible least-iodine total: **55:** 9.25 gI (inverse 6.0 mL/s × 25 mL); **70:** 10.73 (6.0 × 29); **90:** 12.95 (6.0 × 35, cap 27 gI); **110:** 14.80 (6.0 × 40, cap 33 gI). Every weight agrees to **0.00%** and 110 kg is feasible. Under the EID-120 condition the same sweep gives **55:** 11.84 (both searches); **70:** 14.06 (both); **90:** 17.39 / 17.76 (2.08%); **110:** 20.72 / 21.46 (3.45%) — all inside the `max(10%, 2 gI)` tolerance. Before the rework the UI default path differed by 40–49% and 110 kg was infeasible; before the original repair the two searches differed by up to about 30% under EID.

## Limits

This P0/P1/P2/P3 suite confirms code-level invariants, not clinical validity. The P1 local-mixing stage is a deterministic lumped transport kernel on parameterized ideal geometries — **not** a CFD solve — and the four-condition HU curves include source-backed but locally unvalidated estimates as well as explicit illustrative placeholders. The P2 STL cleaning pipeline is a deterministic surface stage; the containerized 3D mesher/CFD solve is the second compute layer and is not run here. The P2 mesh-quality metrics are surface proxies with the same names and hard-gate semantics as the volumetric `checkMesh` receipt. The nozzle reference band and the stratification / pulsatile parameters are illustrative placeholders. The P3 online 0D surrogate is an **interpretable regression distilled from the 0D engine**, and the P3 3D field surrogate is a **self-contained FNO + residual U-Net trained on analytic ideal-geometry fields** — neither is a real CFD solve; the containerized 3D CFD solve remains the second compute layer and is not run here. The P3 discrete OEM acquisition protocols and their HU factors / temporal-blur windows are **illustrative placeholders**; the surrogate labels its applicability domain and never extrapolates silently. Variable-property transport is implemented in P2 but remains a lumped model, not a multicomponent CFD solve. The P7 injection-safety indicators are an **advisory engineering estimate** from the L1 pressure path against published cannula ratings and ACR guidance — they are **not a diagnosis**, they do not replace clinical judgment, and the 325 psi device rating and the 300 psi engine cutoff are deliberately left unreconciled. The P7 catalog records the operator table beside the EU SmPC main values with per-cell provenance; where they disagree the EU value is kept and the conflict is registered rather than resolved. Published TEC/AIF reference curves, a real 3D solve, digitized benchmark calibration, and clinical-data validation of the Test Bolus calibration remain required before any clinical-research validation claim.
