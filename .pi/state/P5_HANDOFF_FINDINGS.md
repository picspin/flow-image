# P5 handoff findings — containerized 3D CFD second compute layer

## Banner rework — direct reference rheology port

**Status:** implemented locally in worktree branch `feat/flow-image-banner`; no push or merge. This round is presentation-only and does not alter numerical calculations.

- Ported the visual implementation directly from `docs/reference-rheology-hero.html`: its 3D simplex and curl noise, `evaluateRheologyField`, finite-difference normal reconstruction, shear-rate viscous drag, capillary ripples, ridged shear-thickening, and radial pulse wave now run in the banner shader.
- Ported the reference topology density: the liquid surface is **256×256**, with a **128×128** wireframe overlay. The reference three-mode targets are retained, and topology wireframe is promoted to the default (0.88 wire over 0.06 surface).
- Kept only strip-specific adaptations: bounded PerspectiveCamera scene, Flow-Image's light Radix banner treatment and app font stack, pale liquid surface, dark-indigo wireframe, capped DPR, visibility pause, reduced-motion static frame, and semantic CSS/WebGL/module fallback. The effect remains locally vendored through `web/vendor/three.module.min.js` with no runtime CDN and no calculation-state access.
- Added direct-port red-first assertions for the reference shader signatures, finite-difference normals, geometry density, reference mode targets, all rheology terms, palette, and app typography. The focused UI, headless, and i18n checks pass. Existing zh/en WebGL captures remain at `docs/banner-web-zh.png` and `docs/banner-web-en.png`; recapture is pending because the browser bridge was unable to attach to its already-running profile.

```handoff
target: w1:p1
topic: direct-reference-rheology-banner-port
findings: The Flow-Image banner now directly ports the reference rheology hero's shader mechanics and dual-layer density: 256×256 surface, 128×128 wireframe, simplex/curl field, viscous wake, capillary and ridged shear response, pulse wave, and spring-damper pointer model. Wireframe is default at the reference target opacity over the reference subtle surface. Only the strip camera, light palette, Flow-Image typography, and protective performance/fallback policy differ. Focused UI, headless, and i18n tests pass; full verify twice and a fresh screenshot capture remain pending due environment access restrictions. Frozen P1/P2 baselines remain 513.3026 and 741.0932 HU from the previously completed smoke verification.
```

## Banner and copy round — Flow-Image masthead

**Status:** superseded by the topology-led rework above. This round is presentation-only and does not alter numerical calculations.

- Added `web/flow-banner.mjs`: a lightweight 54×26 Three.js shader mesh with pointer-driven decaying curl perturbations that evoke a non-Newtonian flow field. It runs only with WebGL and normal motion; it pauses while off-screen and caps device pixel ratio at 1.5. The CSS gradient and semantic text remain when WebGL is unavailable or motion is reduced.
- Vendored **Three.js v0.160.0** at `web/vendor/three.module.min.js`, SHA-256 `3e690ac7d180b0aadf0891bea39eec643e29e2d3e75c99b18689518665f69ba6`. It loads only from the local vendor path; there is no runtime CDN dependency.
- Rewrote hero scope copy for the current CTA and contrast-enhanced CT injection scenarios: coronary/pulmonary, head-neck, abdominal liver, and the main cardiopulmonary pathways. Replaced internal `P5`/`P6` language in the local-3D card with content-led straight-tube, bifurcation, stenosis, and dual-input wording.
- Restyled card navigation as a flat contiguous strip: square corners, 0.5px dividers, no shadow, Radix palette retained, and existing keyboard/sticky/mobile behavior preserved.
- Added red-first `test/banner-ui.test.js`, updated the headless gate for the banner, and captured `docs/banner-web-zh.png` / `docs/banner-web-en.png` from a live WebGL-enabled page. Focused gates passed: `npm run test:ui`, `npm run test:i18n`, `npm run test:headless`, and `npm run smoke`. P1/P2 frozen baselines remained **513.3026 HU** and **741.0932 HU**.

```handoff
target: w1:p1
topic: flow-image-banner-copy-flat-navigation
findings: Interactive locally-vendored Three.js mesh banner added with WebGL and reduced-motion fallbacks. CTA and enhanced-CT scope copy now covers coronary pulmonary head-neck and abdominal liver scenarios. Internal P5/P6 panel labels were replaced with content-led local-3D wording. Breadcrumb cards are a flat sharp-cornered contiguous strip. Focused UI i18n headless and smoke gates passed; zh/en screenshots are docs/banner-web-zh.png and docs/banner-web-en.png; frozen P1/P2 baselines remain 513.3026 and 741.0932 HU.
```

**Status:** P5 scope A complete. Two real OpenFOAM runs committed; `npm run verify` green twice; zh/en screenshots at `docs/p5-web-zh.png` and `docs/p5-web-en.png`.
**Remote actions:** none. Local commit only. Nothing pushed or merged.
**Research-use status:** research prototype only. No calibration is locally phantom-validated.

## Container stack (deliverable 1)

- Image: `flowline-cfd:p5`, built from `opencfd/openfoam-default:2412` (official OpenFOAM Foundation image).
- **Architecture:** the 2412 manifest publishes `linux/arm64`, so the stack runs **natively on this Apple Silicon (arm64) host**. Docker reports server arch `arm64`; `uname -m` inside the container is `aarch64`. **No amd64/QEMU emulation cost.**
- One command to build: `npm run cfd:build`. One command to run: `npm run cfd:run` (writes `container/p5/reference-run/`; `npm run cfd:run:repeat` writes the second run).
- **Meshing choice (justified):** OpenFOAM `blockMesh` for the structured straight tube, with **PyVista** owning the portable surface artifact (`.vtp`). For a simple reference geometry blockMesh is more reproducible and yields a direct cell-quality receipt; `snappyHexMesh` adds a stochastic surface-reconstruction/refinement step whose receipt is harder to gate. VMTK is reserved for centerline extraction on patient-derived geometry, which is a non-goal this round.
- Image build corrections found while building: `docker buildx build --platform` is unavailable in this CLI (use `docker build --platform`); PEP 668 blocks system pip (use a venv); `pyvista==0.44.2` needs `vtk<9.4.0` which has no arm64 wheel (pin `0.46.4`); the image's environment hook is `/openfoam/bash.rc`.

## Reference case (deliverable 2)

- **Straight tube only** (3 mm radius, 40 mm, 12×12×60 hex blocks = 8640 cells). Chain: PyVista geometry → `blockMesh` → `checkMesh` → `icoFoam` with a transient `scalarTransport` function object (contrast) → `surfaceFieldValue` outlet TEC.
- Coupled to the **0D AIF** through an inlet table. Two committed runs: outlet TEC peak **16.033773 mg/mL at 16.629 s**; 0D AIF peak at 16.25 s; coupling error **0.38 s** (gate 2 s); two-run peak difference **0.000%** (gate 1%); solver wall ~382 s per run on arm64.
- **Bifurcation is not run.** It stays a stretch goal and must be reported separately, only after this straight-tube gate is green.

## Mesh-quality receipt (deliverable 3)

- Aligned with P2 contract C: **negative volume hard gate = 0**; non-orthogonality ≤ 135°, skewness < 0.9, min volume > 1e-6.
- Real run: negative volume **0**, `Mesh OK`, max skewness 4.2e-14, min volume 1.6667e-10 m³ (0.1667 mm³), reported in both m³ and mm³.
- Cleaning regression success rate stays at or above 90% (currently **12/12 = 100%**, zero negative volume).

## Field surrogate (deliverable 4)

- `fieldSurrogateTrainingSeam()` ingests the straight-tube CFD TEC as a real-field dataset and reports the **analytic-field-trained vs CFD-field-trained peak error** comparison. The CFD-trained value is a least-squares amplitude fit **in-sample on one case**, so it reads 0.0% by construction and does not show generalisation.
- Status is deliberately `training_seam_only`: one straight-tube case enables ingestion and comparison but is **not** sufficient to claim retraining of the multi-family FNO/U-Net. The multi-family retrain remains open work.

## Verification framework (full)

- **Red first:** `test/p5-cfd.test.js` failed with `ERR_MODULE_NOT_FOUND` before `shared/cfd-reference.mjs` existed. It pins container build failure, negative-volume mesh, solver non-convergence, and AIF coupling misalignment.
- **Property:** `test/p5-property.test.js` — finite/non-negative fields; passive transport cannot amplify the inlet peak.
- **Differential:** `test/p5-differential.test.js` — a time shift fails coupling while an identical rerun does not; the outlet peak tracks the inlet AIF timing.
- **Gate isolation:** P5 is a separate `test:p5` gate so a CFD failure cannot mask a physics failure.
- **End-to-end smoke:** extended with the P5 branch (mesh gate, solver convergence, coupling, two-run reproducibility, frozen baselines).
- **Diff-triggered checklist:** updated for `shared/cfd-reference.mjs` and `container/p5/`.

## Acceptance gates

- One-command container run: `npm run cfd:build` / `npm run cfd:run`.
- Reproducible: two runs agree on peak HU within **1%**.
- Real-CFD TEC time-to-peak within **2 s** of the 0D curve.
- `npm run verify` green twice.
- P1 and P2 baselines **513.3026** and **741.0932 HU** unchanged.

## Non-goals (explicit)

Clinical real-patient geometry; solver tuning beyond the turbulence-model choice; Mini Program work.

## Refinement round (code-review follow-up + UI/SNR)

- **Code-review fixes applied:** the real solver gate now requires a finite residual and real `timeSteps` (65000) and cannot pass by substituting the acceptance limit; mesh metrics (`nonManifoldEdgeCount`, non-orthogonality) are read from checkMesh and a missing metric fails the gate; the coupling gate derives its offset from the committed inlet table (verified against the CCTA 0D AIF) instead of a hard-coded 0; `cfd:run` writes to scratch and committed receipts are promoted from a verified run; the UI labels a fixture run instead of showing gate figures.
- **Receipts regenerated:** two fresh verified runs (`timeSteps: 65000`, `nonManifoldEdgeCount: 0`) were promoted into `container/p5/reference-run` and `reference-run-2`, and their web copies under `web/p5/`. Peak 16.033773 mg/mL at 16.629 s in both; two-run difference 0.000%.
- **UI copy pass:** long strings shortened in both locales; the clinical-copy separator gate (no comma/full-width comma/middle dot) still holds. The CO/CBV helper now shows a short source label and an integer volume (`估算 1055 mL`) so it no longer overflows.
- **Contrast volume:** 5 mL step is a shared contract (`CONTRAST_VOLUME_STEP_ML`, `isContrastVolumeStep`), enforced at the input boundary and in the inverse grid.
- **SNR / noise layer:** new `shared/image-quality.mjs` (`image-quality-v1`) gives estimated noise, CNR, and target-HU fit per anatomy window and ranks the discrete conditions. CCTA 70 kg: EID 80 kVp 26.1 HU noise vs PCCT CdTe 70 keV 20.2 HU. Boundary: model estimate, not dose, not clinical advice.
- **Verification:** `npm run verify` green twice; `test/image-quality.test.js` 6/6; P5 suite 15/15; headless asserts the 58-row SNR table and the short CO/CBV helper.

## Clinical-readability round (folding, copy, evidence export)

- **Code-review nits:** the training-seam comparison fields are named `uncorrectedPeakError` / `amplitudeCorrectedPeakError` with an explicit `inSample: true`; `loadReproducibilityComparison` normalizes each run by the shared committed inlet-table peak rather than run 1's AIF; `renderP2Panel`/`renderP3Panel`/`renderP5Panel` now surface a visible `panel.error` state instead of silently returning; the missing `p5.fixtureOnly` key was added.
- **Unsuitable SNR conditions fold:** the 46 failing conditions render behind a count-labeled toggle (`展开 46 项不适合条件`) and start hidden, so the page body shows 12 suitable rows plus the summary. New keys `iq.showAll`/`iq.hideAll`/`iq.unsuitableSummary`; new `.table-toggle` / `.iq-note` styles.
- **Chinese copy corrected:** `p2.heading` was the literal translation "网格与流动检查" and `p2.cleaningHeading` was "STL 清洗与网格质量回执" — both reworded to clinical language ("计算质量核查", "血管模型清理与质量确认"); the P2 boundary now reads "计算前置核查与 0D 模型" rather than "确定性表面与 0D 脊柱". English follows ("Computational quality checks", "Vessel-model cleanup and quality confirmation").
- **Evidence export:** new `shared/evidence-export.mjs` (`evidence-export-v1`) converges the current computation into one normalized document — study/imaging, patient and circulation, protocol, results, the full 58-condition SNR table, the P1/P2/P3 detail tables, the P5 CFD receipt, and every panel boundary — and renders it as **JSON**, **Markdown**, or **CSV**. The three formats carry the same numbers; the CSV is long-format `section,item,value,unit,note` for a spreadsheet. Downloads are named `flowline-evidence-<scenario>-<stamp>.<ext>`.
- **Detail tables fold:** the P1 comparison, P2 defect-regression, P3 inverse/field/acquisition tables sit in native `<details>` folds that start closed, so the body reads as verdicts and the raw numbers travel in the export.
- **Verification:** `npm run verify` green twice (186 assertions); `test/evidence-export.test.js` 6/6; the headless check drives the real buttons (toggle reveals/hides the folded rows, the CSV button downloads and reports the file, every detail fold starts closed).
- **i18n:** key set grew to **297 keys** per locale, still identical across locales.

## Handoff fence

```handoff
target: w1:p1
topic: hemo-p5
findings: P5 containerized 3D CFD second compute layer delivered for the straight-tube reference case, plus a refinement round and a clinical-readability round. Image flowline-cfd:p5 builds from opencfd/openfoam-default:2412 (linux/arm64, native on Apple Silicon, no emulation; about 382 s solver wall per run). Meshing is OpenFOAM blockMesh with PyVista surface provenance; the chain is PyVista -> blockMesh (8640 cells) -> checkMesh -> icoFoam with a transient scalarTransport function object, coupled to the 0D AIF through an inlet table. Two committed real runs (timeSteps 65000, nonManifoldEdgeCount 0): negative volume 0, Mesh OK, outlet TEC peak 16.033773 mg/mL at 16.629 s versus the 0D AIF peak at 16.25 s (coupling error 0.38 s, gate 2 s); two-run difference 0.000 percent (gate 1 percent). Code-review follow-up hardened the gates: the solver gate requires a finite residual and real time steps and cannot substitute the acceptance limit; mesh metrics are read from checkMesh and a missing metric fails; the coupling offset is derived from the committed inlet table verified against the CCTA 0D AIF; cfd:run writes to scratch and committed receipts are promoted from a verified run; the UI labels a fixture run rather than showing gate figures. A new research-only SNR/noise layer (shared/image-quality.mjs) reports estimated noise, CNR, and target-HU fit per anatomy window and ranks the 58 discrete conditions; CCTA 70 kg gives EID 80 kVp 26.1 HU noise versus PCCT CdTe 70 keV 20.2 HU. It is a model estimate, not a dose measurement or clinical advice. Contrast volume is a 5 mL step contract enforced at the input boundary and in the inverse grid. The clinical-readability round folds the 46 unsuitable SNR conditions behind a count-labeled toggle and puts the P1/P2/P3 detail tables in closed details folds, and corrects the literal Chinese translations of the P2 heading and cleaning heading to clinical language. A new evidence-export layer (shared/evidence-export.mjs, evidence-export-v1) converges the whole computation - including the full 58-condition SNR table, the P1/P2/P3 detail tables, the P5 CFD receipt, and every panel boundary - into one normalized document downloadable as JSON, Markdown, or CSV; the three formats describe the same numbers and the CSV is long-format section,item,value,unit,note. Bifurcation not run; it stays a later goal gated on the straight-tube gate. Acceptance: one-command container run, two runs within 1 percent, CFD TEC within 2 s of 0D, npm run verify green twice, P1/P2 baselines 513.3026 and 741.0932 HU unchanged. Non-goals: clinical geometry, solver tuning beyond the turbulence model choice, Mini Program work.
```

## Weight-scaling repair handoff (2026-12-07)

- **LBW / CBV:** The model now uses published James `a·W − b·(W/H)²` while its local slope is positive; when it turns over, Boer is selected, with a strict monotonicity guard across 40–150 kg and a 30–100% body-weight clamp. Default 175 cm male at 70 kg is **56.52 kg** / CBV **847.8 mL**, replacing Devine **70.3 kg** / **1055 mL**. BSA is unchanged.
- **Re-pinned anchors:** PCCT CCTA P1 **513.3026 → 588.6087 HU**; default-PCCT CTPA P2 **741.0932 → 742.5214 HU**; PCCT CCTA anchor **834.1167 → 588.6087 HU**. Every dependent P2/P3/P5/P6/smoke literal was updated deliberately.
- **P5 recheck:** The inlet table was regenerated from the corrected live 0D AIF and two OpenFOAM arm64 receipts were promoted. Inlet table offset **0 s**, CFD outlet timing error **0.142 s** (≤2 s), 8640 cells, zero negative volume, 65000 steps, final residual **5.452e-11**, and the two receipts reproduce exactly.
- **Inverse alignment / cap:** Both searches are feasibility-first then least iodine; `solveInverse` uses the selected agent's catalog concentration rather than 0.37 gI/mL and searches past its first feasible point. An omitted cap is `max(22, 0.300 × weightKg)` gI while explicit standard-case caps and 22.2 gI baseline stay unchanged. In the matching EID-120 CCTA sweep, both return 12.95 / 15.17 / 19.24 / 22.94 gI at 55 / 70 / 90 / 110 kg; 110 kg is feasible at its 33 gI cap.

```handoff
target: flow-image:weight-scaling
topic: monotone-lbw-inverse-alignment-and-p5-receipt
findings: Red-first weight-scaling tests implement the user-selected hybrid method: published James LBW is used while its derivative is positive, then Boer is selected after its quadratic turn-over, with a strict 40–150 kg monotonicity guard and a 30–100 percent body-weight clamp. Default 175 cm male 70 kg changes from Devine LBW 70.3 kg / CBV 1055 mL to 56.52 kg / 847.8 mL. Frozen P1/P2 anchors were deliberately re-pinned: P1 PCCT CCTA 513.3026 to 588.6087 HU, P2 default-PCCT CTPA 741.0932 to 742.5214 HU, and the old PCCT CCTA anchor 834.1167 to 588.6087 HU. The UI protocol and inverse searches now share feasibility-first, least-total-iodine selection; absent an explicit cap, the inverse uses max(22, 0.300 × kg) gI, and the inverse uses the active contrast agent catalog concentration instead of a 0.37 literal. The 55/70/90/110 kg matching CCTA sweep returns the same feasible iodine from both searches: 12.95/15.17/19.24/22.94 gI. P5 inlet table and two OpenFOAM arm64 receipts were regenerated: inlet offset 0 s, CFD peak-time error 0.142 s, zero negative cells, residual 5.452e-11. Full verification remains the final release gate; no remote action or push was performed.
```

## Limits

The container receipts and gates confirm code- and solve-level research invariants only. They are not clinical validation, patient-specific prediction, or a scan-protocol recommendation. The field surrogate is not retrained on a broad CFD corpus in this round. A local phantom program and prospective clinical validation remain required before any validation claim.

## UI round handoff — Flow-Image rename, copy change, five-card restructure

**Status:** UI round complete locally. No remote action, push, merge or secret access.

- **Item 1 — copy change:** "research prototype not for clinical use" replaced by "research prototype, for clinical reference only" (zh 研究原型 仅供临床参考) in the header status, footer, P6 liver estimate note, and the README research-only statement. Old wording asserted absent in both locales.
- **Item 2 — rename:** product name Flowline → Flow-Image (zh 流体成像) across all user-visible strings (`app.title`, `app.brandName`, `app.brandSub`, `footer.text`, `mp.title`), the page title, the Mini Program `navigationBarTitleText`, and the README/Mini Program README headings. Deliberately NOT renamed: repo paths, git history, the container image `flowline-cfd:p5`, the `flowline.locale` storage key, and the `flowline-evidence-*` download names, because they are not user-visible or are load-bearing identifiers.
- **Item 3 — five cards:** the long page is five breadcrumb cards, one pane visible at a time. The structure lives in `shared/ui-cards.mjs` (reusable by the Mini Program frontend): home; imaging (SNR condition table and the same-concentration multi-condition curves side by side); quality (P2); cfd (P5+P6 combined); protocol (P3 + Test Bolus calibration + evidence export). Every panel belongs to exactly one card, so no number is shown twice and none is dropped. Nav is sticky, keyboard-navigable with wrapping arrows, and scrolls on one line at phone width.
- **Small text:** each pane carries a collapsible "what this page shows and how to read it" explanation; the pressure gate, method limits, and the P2/P3/P5/P6 provenance and research-only facts moved inside those explanations or the evidence export rather than standing as free-standing rule text.
- **Gates:** new isolated gate `npm run test:ui` (`test/ui-cards.test.js`) plus the updated headless gate (five crumbs, one visible pane, crumb click and keyboard wrap, the imaging split, the new product name and copy in both locales). `npm run verify` green twice; P1/P2 baselines 513.3026 and 741.0932 HU unchanged. Screenshots: `docs/ui-cards-zh.png`, `docs/ui-cards-en.png`.

## P6 handoff — 0D protocol refinement plus local 3D validation

**Status:** P6 complete locally. No remote action, push, merge or secret access.

- **Dose and safety:** contrast is a 1 mL shared contract from 20–90 mL in UI and authoritative 0D optimizer grids. Extravasation safety remains L1 Hagen–Poiseuille plus local losses with the 300 psi hard cutoff. Frozen P1/P2 peaks remain 513.3026 and 741.0932 HU.
- **Architecture:** four-compartment 0D remains the protocol/TDC inverse-search engine. OpenFOAM is P1 field validation/display only and is not invoked by `optimizeProtocol()`. Wide CFD retraining remains out of scope.
- **Bifurcation receipts:** nine real idealized structured 3D OpenFOAM cases are committed under `container/p5/bifurcation-calibration/`: carotid symmetric/ICA-dominant/ECA-dominant, aortoiliac symmetric/left-dominant/right-dominant, and coronary symmetric/side-branch-30/side-branch-50. All receipts have 960 cells, zero negative volumes, `Mesh OK`, finite residuals below 1e-5 and completed end time. Promotion verifies every receipt before generating the browser-safe registry. Derived transfer values: carotid split 0.5000 delay 0.3747 s dispersion 0.0057 s retention 0.9998; aortoiliac 0.5000, 0.2667 s, 0.0020 s, 0.9999; coronary 0.5082, 0.4647 s, 0.0155 s, 0.9996. These are idealized calibration-style data, not patient-specific claims.
- **Scenarios:** head-neck CTA applies the promoted carotid kernel with the supplied 300–420 HU carotid/MCA and 90–150 HU trigger anchors (120 HU preferred) while preserving the pressure gate. Liver CTA is split: the injection protocol is enabled on the same L1 Hagen–Poiseuille plus hard-cutoff path as aorta and head-neck and does not depend on the dual input, while the liver-bed enhancement prediction is a gated literature estimate. The minimal dual-input form is two chains plus weighting (HA delay 3.0 s, merged splanchnic/PV equivalent kernel d_PV 13.0 s with wider dispersion, w_HA 0.22 / w_PV 0.78), no 1D arterial tree. Every parameter is a sourced literature estimate with provenance, none locally validated.
- **Stenosis:** 30–49%, 50–69% and 70–99% ROI-average transfer kernels report distal sufficiency, peak delay, qualitative filling uniformity and low/moderate/high pseudo-filling-defect risk. The UI/export makes the explicit boundary: this is not a CT-FFR solver.
- **Evidence:** 4D-flow MRI anchors are provenance-only and do not alter default boundaries or build a solver. The 40 keV CdTe penalty remains a condition-specific BJR 2023 literature estimate (PMID 36633005; 69% noise anchor, QIR/dose conditions recorded). Fourier support is DOI `10.1007/s13246-024-01499-6`, correct PMID 39658761; PMID 38560586 is unrelated and excluded.
- **Gates:** P6 has an isolated test gate (`npm run test:p6`), calibration-promotion receipt validation, target non-negativity property coverage, identity-kernel frozen-baseline differential coverage, head-neck and split-liver smoke checks, liver dual-input gate and provenance coverage, and both-locale UI coverage. Full verification and screenshots are recorded with this local handoff.

```handoff
 target: p6:p0-p1
 topic: zero-d-protocol-and-bifurcation-validation
 findings: 0D remains the only inverse-search and TDC engine. Nine real verified OpenFOAM idealized bifurcation cases were promoted into three small transfer-kernel receipts for P1 validation/display. Head-neck CTA uses the calibrated carotid kernel with the supplied HU and trigger anchors while preserving the hard injection-pressure gate. Liver CTA is split: the injection protocol is enabled on the same L1 Hagen-Poiseuille plus hard-cutoff path as aorta and head-neck and is independent of the dual input, while the liver-bed enhancement prediction is a gated literature estimate using a minimal dual-input form (hepatic-artery chain plus a merged splanchnic/portal equivalent kernel, weighted by blood-supply share, no 1D arterial tree). Every liver parameter is a sourced literature estimate with recorded provenance and no local validation; the acceptance gates only confirm internal consistency with the published curves. Stenosis assessment is ROI-average transport only and explicitly not CT-FFR. The 40 keV PCD-CT BJR literature anchor and published 4D-flow provenance are recorded with condition and scope limits. P1/P2 frozen baselines remain 513.3026 and 741.0932 HU.
```

## P7 handoff — contrast catalog, 10 kVp ladder, scenario decoupling, citations, injection safety, ten home metrics

**Status:** P7 complete locally. No remote action, push, merge or secret access.

- **Item 1 — contrast catalog.** `shared/contrast-catalog.mjs` (`contrast-catalog-v2`) records the operator's 15-row table (generic, viscosity at 37 °C, osmolality) with **per-cell provenance** (`eu_smpc` / `us_fda` / `operator_table` / `unverified`). Generic→brand mapping: Iopromide Ultravist, Iohexol Omnipaque, Iodixanol Visipaque, Iopamidol Isovue, Iomeprol Iomeron, Iotribidol Xenetix, Ioversol Optiray. **Eight concentrations added** (including Iodixanol 270 = `visipaque_270` with both density endpoints), taking the catalog to **16** rows; every populated cell carries provenance and `runnable` matches density availability. **No EU main value was silently overwritten:** seven disagreements are registered in `CATALOG_CONFLICTS` with the EU value kept — Ultravist 300 osmolality 590/586; Omnipaque 300 6.1/640 vs 6.3/672; Omnipaque 350 10.6/780 vs 10.4/844; Visipaque 270 viscosity 5.8/6.3; Visipaque 320 11.4/11.8; Iomeron 300 4.5/521 vs 4.7/600; Iomeron 400 12.6/726 vs 13.6/900. The UI catalog panel shows all 16 rows with provenance and conflict columns, an added-this-round badge on the eight added concentrations, and an added-this-round summary figure.
- **Item 2 — EID tube voltage.** `ENERGY_LADDERS.eid` is now 70–140 kVp in **10 kVp steps** (8 stops; was 5). Every step is its own addressable imaging condition; 95 kVp is not. The calibration registry grows to **64** conditions, the new EID conditions stay explicit illustrative placeholders, and the SNR ranking and the evidence SNR table cover all 64.
- **Item 3 — scenario decoupling.** `shared/scenario-validation.mjs` (`local-validation-panels-v1`) declares each scenario's local-validation scope and `validationPanelsFor()` derives the panel list from the flags: CCTA `[p5, p6-bifurcation, p6-stenosis]`, CTPA `[p5]`, head-neck `[p5, p6-bifurcation]` (carotid family), liver CTA `[p5, p6-liver]`. Liver dual-input and liver-bed enhancement appear **only** under liver CTA; non-liver validation never appears under liver CTA; each non-liver scenario shows only its own bifurcation family; the straight-tube CFD receipt stays available everywhere as scenario-independent reference evidence; an unknown scenario yields no panels, not a default. **The evidence export carries the same scoping** (`p6Section`): CTPA emits **no** `p6` section rather than an empty one.
- **Item 4 — citations.** `shared/citations.mjs` (`citations-v1`) holds `keiding2012` (Keiding, J Nucl Med 2012;53(3):425–433, doi 10.2967/jnumed.111.100214 — 25% HA / 75% PV), `schober2004` (Schoeber, Eur J Radiol 2004;51(1):19–26 — simulated vs empiric liver enhancement), `sahbaee2016` (Sahbaee, J Med Imaging 2016;3(1):013501, PMC4720919 — compartment table), each `literature_estimate` and `locallyValidated: false`. `citationMarker()` resolves an id to its list index and `renderCitationMarker()` renders `<sup class="cite">1</sup>` (grouped `1,3`); an unknown id is dropped, never rendered as NaN. The liver panel carries `1,2,3`, the reference list renders once and is hidden when no visible panel cites it, and the sources travel with the estimate in the evidence export.
- **Item 5 — injection safety.** `shared/injection-safety.mjs` (`injection-safety-v1`) extends the L1 pressure path (Hagen–Poiseuille friction + local loss `Kρv²/2` + saline Blasius branch + the hard 300 psi cutoff) with advisory indicators: cannula gauge vs planned rate, needle-tip dynamic pressure, pressure margin to the limit, extravasation-risk flags and a risk level — always `advisory: true`, `isDiagnosis: false`. Anchors recorded: BD Venflon rated maxima (22G 4.5 / 3.0 above 11.8 cP; 20G 9.0 / 6.0; 18G 13.0 / 9.0) at a 325 psi device rating, ACR guidance, and prospective iomeprol 400 complication rates (22G 1.48%, 20G 0.81%, 18G 0.26%). **The 325 psi device rating and the engine's 300 psi cutoff are both recorded and deliberately left unreconciled.** The inverse carries the indicators on every candidate and breaks ties toward the safer one, so a high-risk protocol is never preferred when a safe one meets the target.
- **Item 6 — home metrics.** `shared/home-metrics.mjs` (`home-metrics-v1`) fixes the sidebar at **ten** metrics: roiPeak, timeToPeak, targetWindow, totalIodine, effectiveRate, systemPressure, cnrProxy, **snr**, **injectionSafety**, coCbv. SNR is the raw computed `cnr` from the image-quality module; injection safety reports the advisory risk level; a missing assessment degrades to `null` rather than throwing.
- **Gates:** new isolated gate `npm run test:p7` — 45 cases across `test/p7-contrast-catalog.test.js` (10), `test/p7-injection-safety.test.js` (9), `test/p7-scenario-scope.test.js` (8), `test/p7-citations.test.js` (7), `test/p7-imaging-ladder.test.js` (6), `test/p7-home-metrics.test.js` (5). The headless gate drives the real page: EID slider 8 steps, SNR table 64 rows, ten home metrics with the SNR and injection-safety labels, safety panel ≥6 figures, catalog 16 rows with eight added-this-round badges, CCTA hides the liver panel and the reference list while showing the bifurcation panel (≥3 figures), liver CTA shows the liver panel with ≥1 `sup.cite` and a reference list of ≥3 entries. `npm run verify` green twice; P1/P2 baselines **513.3026 / 741.0932 HU** unchanged. i18n key set is **422 keys** per locale, identical across locales. Screenshots: `docs/p7-home-zh.png`, `docs/p7-home-en.png`, `docs/p7-liver-zh.png`, `docs/p7-cfd-zh.png`, `docs/p7-home-phone-zh.png`.

```handoff
 target: w1:p1
 topic: hemo-p7-catalog-ladder-scope-citations-safety-metrics
 findings: Six operator decisions implemented as platform-neutral modules so the Mini Program frontend can reuse them. (1) shared/contrast-catalog.mjs (contrast-catalog-v1) records the operator 15-row table with per-cell provenance from CELL_PROVENANCE and maps generics to brands; eight concentrations were added including Iodixanol 270, taking the catalog to 16 rows with a runnable flag tied to density availability and an added-this-round flag on the eight added concentrations. No EU SmPC main value was silently overwritten: seven conflicts are registered in CATALOG_CONFLICTS and the EU value is kept. (2) ENERGY_LADDERS.eid is 70-140 kVp in 10 kVp steps, every step addressable, the calibration registry grew to 64 conditions and the new EID conditions stay illustrative placeholders. (3) shared/scenario-validation.mjs (local-validation-panels-v1) decouples the 0D scenarios from the 3D local-validation panels: liver content appears only under liver CTA, non-liver validation never under liver CTA, each non-liver scenario shows only its own bifurcation family, the straight-tube receipt stays everywhere, and an unknown scenario yields no panels; the evidence export p6Section carries the same scoping and CTPA emits no p6 section. (4) shared/citations.mjs (citations-v1) holds the three liver anchors (Keiding 2012 25 percent HA 75 percent PV, Schoeber 2004 simulated versus empiric liver enhancement, Sahbaee 2016 PMC4720919 compartment table), all literature_estimate and not locally validated, with a reusable superscript mechanism that drops unknown ids rather than rendering NaN and whose sources travel in the evidence export. (5) shared/injection-safety.mjs (injection-safety-v1) adds advisory indicators to the inverse calculation from the L1 pressure path: gauge versus planned rate, needle-tip dynamic pressure, pressure margin, extravasation flags and a risk level, with the BD Venflon 325 psi device rating and the engine 300 psi cutoff both recorded and deliberately unreconciled; the optimizer breaks ties toward the safer candidate. (6) shared/home-metrics.mjs (home-metrics-v1) raises the home sidebar from eight to ten metrics by surfacing SNR and the injection-safety risk level. Verification: new isolated gate npm run test:p7 with 45 cases; the headless gate drives the real page for the 8-step EID slider, the 64-row SNR table, ten home metrics, the safety panel, the 16-row catalog, CCTA hiding the liver panel and reference list, and liver CTA showing the liver panel with superscript citations and a reference list; npm run verify green twice; P1/P2 baselines 513.3026 and 741.0932 HU unchanged; i18n 422 keys per locale in both locales. Non-goals: no push, no remote action, no secret access.
```

## Catalog gapfill handoff — EU-primary X-ray values and MR references

**Status:** Scoped catalog gapfill complete locally. No remote action, push, merge, or secret access.

- **Scope and red-first gate:** `test/p7-catalog-gapfill.test.js` (9 cases) was added to `npm run test:p7`; it pins only the 300–400 mg I/mL X-ray rows plus MR reference agents and rejects changes to the low-concentration appendix rows. Full `npm run verify` passed twice.
- **Manufacturer-stated density cells:** Isovue 300/370 receive EU Iopamiro SmPC density @20°C/@37°C: **1.335/1.328** and **1.415/1.405 g/mL**. Iomeron 300/350/400 receive US FDA IOMERVU label d20/4 values **1.334/1.390/1.446**. Iomeron @37°C remains null; there is no interpolation. Isovue 300's US specific gravity @37°C **1.339** remains a labelled substitute and is not converted into density.
- **EU-primary Optiray and documentary differences:** Optiray osmolality is EU-primary at **645/700/780 mOsm/kg**; US **651/702/792** remains registered alongside the retained EU values. D9 records Isovue 300 EU density 1.328 vs US specific gravity 1.339 @37°C. D10 records the Guerbet OptiRAY brochure's erroneous 20°C heading for values that are actually 25°C. `CATALOG_DIFFERENCES` is deliberately separate from the operator-table conflict registry.
- **MR and derived estimates:** `MR_REFERENCE_AGENTS.magnevist` records UK SmPC osmolarity **1440 mOsm/L @37°C** with its source receipt. Derived estimates are isolated in `DERIVED_OSMOLARITY_ESTIMATES`: Isovue 300 ≈440 Isovue 370 ≈516 and Dotarem ≈1077 mOsm/L; all are marked derived with the stated water-fraction method and ±5% tolerance and are never written into measured osmolality cells or represented as manufacturer values. The van't Hoff route is explicitly prohibited for osmolarity.
- **Traceability and UI check:** Per-cell source receipts name the Iopamiro EU SmPC and FDA IOMERVU label URLs/sections. The UI catalog remains 16 X-ray rows; Isovue 300/370 become selectable and no MR reference is placed in the iodine injector selector. Real Chrome rendered the Chinese page without console warnings/errors; fresh capture: `docs/catalog-gapfill-zh.png`.
- **Frozen baselines:** P1/P2 remain **513.3026 / 741.0932 HU**.

```handoff
 target: flow-image:contrast-catalog
 topic: scoped-manufacturer-gapfill-and-labelled-estimates
 findings: The 2026-12-06 scoped catalog gapfill is complete. Red-first P7 tests cover manufacturer-stated Isovue EU density endpoints Iomeron US-label d20/4 values Optiray EU-primary osmolality MR Magnevist osmolarity derived-estimate labelling and the explicit no-interpolation/no-low-concentration policy. Isovue 300/370 now have EU Iopamiro density 1.335/1.328 and 1.415/1.405 g/mL at 20/37 C. Iomeron 300/350/400 have FDA IOMERVU density 1.334/1.390/1.446 at 20 C only and stay non-runnable. Optiray uses EU 645/700/780 mOsm/kg while US 651/702/792 remains registered. Magnevist UK SmPC osmolarity is 1440 mOsm/L at 37 C. Isovue 300 ~440 Isovue 370 ~516 and Dotarem ~1077 mOsm/L are separate derived values with a stated water-fraction method and +/-5 percent never manufacturer measurements. D9 records density versus specific gravity without conversion D10 bars the 25 C brochure values from filling 20 C viscosity. Per-cell source receipts are present. Real Chinese UI capture is docs/catalog-gapfill-zh.png with no console warnings/errors. npm run verify passed twice P1/P2 baselines remain 513.3026 and 741.0932 HU. No push remote action or secret access.
```

## Font vendoring handoff — offline Flow-Image app typography

**Status:** Font vendoring complete locally. No remote action, push, merge, or secret access.

- `web/styles.css` no longer imports Google Fonts. It declares local `@font-face` rules under the existing family names: **DM Sans** optical size 9–40 at weights 400/500/600/700 and **IBM Plex Mono** at weights 400/500. The existing `--sans` and `--mono` tokens and fallback stacks are unchanged, so the visual type stack does not change.
- The exact Google Fonts stylesheet response was vendored under `web/vendor/fonts/`: **14** WOFF2 Unicode subsets (DM Sans Latin/Latin Extended; IBM Plex Mono at each weight for Cyrillic Extended, Cyrillic, symbols, Vietnamese, Latin Extended, and Latin). Each CSS-declared asset is checked in and has a WOFF2 header; app source contains no `fonts.googleapis.com` or `fonts.gstatic.com` reference.
- **New isolated gate:** `npm run test:fonts` (`test/font-vendoring.test.js`, 3 cases) checks absence of Google hosts and stylesheet imports, exact family/weight declarations, unchanged tokens, the complete declared subset set, and local WOFF2 signatures.
- **Headless offline proof:** the existing real-Chrome gate now waits for `document.fonts.ready`, asserts locally loaded DM Sans and IBM Plex Mono faces, and refuses any Google Fonts URL found in clean-navigation resource timing. It runs against the local static server, verifying the page renders from vendored assets rather than CDN cache.
- **Verification:** `npm run verify` green twice; frozen P1/P2 baselines remain **513.3026 / 741.0932 HU**. Fresh Chinese screenshot: `docs/fonts-vendored-zh.png`.
- **Scope:** `xie-liu-dong-li-xue-sha-he-she-ji-fang-an.html` is a historical standalone design artifact, not an application asset or Flow-Image runtime path; the Flow-Image app path is free of Google Fonts hosts.

```handoff
 target: flow-image:web
 topic: local-font-vendoring-offline-render
 findings: Flow-Image has no runtime Google Fonts dependency. The former Google Fonts CSS request was replaced with local @font-face declarations in web/styles.css that preserve the exact family names, visual weights, optical-size behavior, and existing --sans/--mono fallback tokens: DM Sans optical size 9-40 at 400/500/600/700 and IBM Plex Mono at 400/500. Fourteen exact WOFF2 Unicode-subset assets are checked into web/vendor/fonts and every CSS-declared path is verified as a real WOFF2. New npm run test:fonts (3 cases) rejects Google host URLs and stylesheet imports, verifies all requested family/weight declarations and unchanged tokens, and confirms all declared local WOFF2 files. The real headless Chrome gate now waits for document.fonts.ready, confirms loaded local DM Sans and IBM Plex Mono faces, and rejects any Google Fonts resource URL; it runs from the local static server to prove offline render. npm run verify passed twice; P1/P2 baselines remain 513.3026 and 741.0932 HU. Fresh Chinese capture: docs/fonts-vendored-zh.png. No push, remote action, or secret access.
```
