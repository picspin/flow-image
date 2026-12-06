# P5 handoff findings — containerized 3D CFD second compute layer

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
