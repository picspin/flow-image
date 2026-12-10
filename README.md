# Flow-Image — hemodynamics sandbox P0–P3

> **Research prototype only. Not clinical decision support and not a treatment or scan-protocol recommendation.**

A local Web prototype for a four-compartment 0D contrast model:

`peripheral injection → right heart → pulmonary circulation → left heart / aortic root`

P0–P1 are intentionally limited to **CCTA** and **CTPA**. P0 covers IDR, cardiac output, and saline flush; P1 adds the 0D→3D local-mixing coupling and conditioned virtual HU; P2 adds the STL cleaning pipeline (contract C mesh-quality receipt), variable-viscosity/density transport with gravitational stratification, and pulsatile flow; P3 adds the online surrogate (interpretable 0D regression + FNO/residual-U-Net 3D field surrogate), inverse optimization, Test Bolus calibration, and the discrete OEM acquisition protocols. The heavy 3D CFD solve remains the second compute layer and is not run here.

## Run locally

```bash
npm run verify
npm run serve
# then open http://127.0.0.1:4173
```

There are no third-party runtime dependencies.

## Publish the static research demo

In **Settings → Pages → Build and deployment**, choose **GitHub Actions**.
The Pages workflow validates the packaged site under `/flow-image/`; a successful
run on `master` publishes it to <https://picspin.github.io/flow-image/>.
Only browser assets and the checked-in synthetic reference cases are packaged.
OpenFOAM is not run by the website. Do not add patient data to the public demo.


### GitHub Actions end-to-end checks

- **Browser and model regression** runs `npm run verify` with pinned Chrome for Testing required on Linux. The browser uses the application's real HTTP handler, changes an input, checks that the visible simulation result changes, and downloads and compares the CSV bytes. Use `CHROME_BIN=/path/to/chrome npm run test:headless` to reproduce locally.
- **Fresh OpenFOAM (ARM64)** regenerates the CCTA 0D inlet, rebuilds the wheel cache and container, runs the synthetic straight-tube case, and validates the new TEC and mesh/solver/coupling receipts. It cannot pass using the checked-in solver output alone. The reference receipt is used only as a numerical regression baseline.

Both jobs test synthetic engineering behavior. They do not exercise an independently measured patient cohort, or a browser-triggered CFD service.


## Core requirements implemented

- Contrast is a variable-property state: catalog-backed, temperature-dependent viscosity and density are passed through each injection phase.
- Separate catheter and extension-tube pressure terms, plus local loss `Kρv²/2`.
- 300 psi hard pressure-clamp, rather than pre-limit soft derating.
- TBW, LBW, or BSA blood-volume basis; TBW is the default and applies Bae's 5.0 L blood / 40 L total-body-water ratio (125 mL/kg whole blood; 8.75 L at 70 kg). The four-CSTR transport capacity is explicitly recalibrated and reported separately so this physiologic reporting basis does not silently alter the model's reference transit time.
- Contract-style `co_source` labels: `measured`, `estimated_from_demographics`, `test_bolus_calibrated`.
- `ImagingCondition` carries HU calibration, noise penalty, CNR reference, and patient attenuation interface; display WW/WL is separate under `EvaluationCondition`.
- The contrast agent catalog has EU-primary values and preserves unverified cells as `null`. The Web selector omits any agent whose density cannot be calculated without inventing a value.
- Bilingual UI (Chinese default, English toggle) driven entirely by `shared/i18n.mjs`; the choice persists in `localStorage`. Both locales define an identical key set, enforced by a missing-key test.
- CT type is selected first, followed by an independent discrete-step slider. EID-CT uses 70, 80, 100, 120, and 140 kVp; PCCT uses 40–190 keV in 10 keV virtual-monoenergetic steps. The slider stores a ladder index so it does not falsely imply a continuous physical axis. EID-CT is represented as separate wide-detector and dual-source types; PCCT-CdTe, PCCT-CdZnTe, and PCCT deep-silicon are separate detector-material types. Acquisition R-R mode remains a discrete factor in HU conversion and the surrogate input.
- `shared/calibration-registry.mjs` provides **58** versioned per-CT-type/per-energy calibration records with a source citation and date. The available PCCT-CdTe and EID source-backed records are marked as literature/vendor-data estimates; every unsourced combination, including all PCCT-CdZnTe conditions, remains an explicit illustrative placeholder. No calibration record claims local phantom validation.
- `shared/tec-reference-curves.mjs` archives published CCTA and CTPA bolus reference curves and tolerance budgets. Regression gates require peak time within 2 s and peak value within 15%. The online surrogate is a lightweight interpretable regression; the 3D field surrogate is used only when a field is needed and labels its applicability domain.
- `miniprogram/` is a deliberately non-blocking scaffold that imports `shared/zero-d.mjs` and `shared/i18n.mjs`, the same engine and dictionary used by the Web app. It has no AppID, account, networking, or data persistence.
- P5 adds the containerized 3D CFD second compute layer: `container/p5/` builds `flowline-cfd:p5` from `opencfd/openfoam-default:2412` at `linux/arm64` (native on Apple Silicon, no emulation). The straight-tube reference case runs PyVista geometry → blockMesh → icoFoam with a transient `scalarTransport` function object, couples the 0D AIF through an inlet table, and writes a machine-readable mesh/solver/coupling receipt. Two committed runs agree exactly (peak 16.033773 mg/mL at 16.629 s, 0.38 s from the 0D peak). `npm run cfd:build` then `npm run cfd:run` writes scratch output; committed receipts are promoted only after verification.
- P6 adds three calibrated idealized 3D OpenFOAM bifurcation families: carotid head-neck, aortoiliac abdominal and coronary CCTA. Three verified cases per class are promoted under `container/p5/bifurcation-calibration/` and aggregated into a small 0D transfer-kernel receipt. The 0D engine remains the only protocol inverse-search/TDC path; 3D is P1 validation/display evidence and never runs in the inner search. Broad CFD retraining is out of scope.
- Head-neck CTA uses the promoted carotid kernel with a 300–420 HU carotid/MCA anchor and 90–150 HU trigger range (120 HU preferred). Liver CTA is split: the injection protocol is enabled on the same L1 Hagen–Poiseuille plus hard-cutoff path as aorta and head-neck and does not depend on the dual input, while the liver-bed enhancement prediction uses a minimal dual-input form (hepatic-artery chain plus a merged splanchnic/portal equivalent kernel, weighted by blood-supply share, no 1D arterial tree). Every liver parameter is a sourced literature estimate with recorded provenance and no local validation; explicit acceptance gates check only internal consistency with the published curves. The three stenosis intervals provide an ROI-average filling assessment with an explicit non-CT-FFR boundary.
- `shared/image-quality.mjs` adds a research-only SNR/noise assessment: estimated noise, CNR, and target-HU fit for the declared anatomy window, plus a within-model ranking of the discrete conditions. The 40 keV CdTe PCD-CT entry is a condition-specific BJR 2023 literature estimate (PMID 36633005), never a universal energy/noise formula. Values are model estimates, not dose measurements or clinical advice.
- Contrast volume steps in 1 mL increments (`CONTRAST_VOLUME_STEP_ML`), enforced at the UI input boundary and honored by the inverse-optimizer grids.
- `shared/evidence-export.mjs` converges the page's detailed engineering tables into one downloadable evidence document (`evidence-export-v1`) rendered as JSON, Markdown, or CSV. The three formats describe the same numbers, so the export is auditable; unsuitable SNR rows fold behind a count-labeled toggle and the detail tables sit in closed `<details>` folds so the page body reads as verdicts rather than raw tables.

## Architecture

- `shared/zero-d.mjs` — platform-neutral physics and data contracts.
- `shared/spectrum.mjs` — detector-material CT types and cited EID kVp / PCCT keV step ladders.
- `shared/calibration-registry.mjs` — versioned per-type/per-energy sourced and placeholder HU calibration records.
- `shared/imaging.mjs` — conditioned virtual-HU registry and CT type → independent discrete energy-slider hierarchy.
- `shared/tec-reference-curves.mjs` — published CCTA/CTPA reference curves and regression tolerances.
- `shared/local-mixing.mjs` — P1 0D→3D local-mixing stage and reserved surrogate seam.
- `shared/cross-vendor-demo.mjs` — P1 cross-vendor four-curve demo and case library.
- `shared/stl-io.mjs`, `shared/stl-cleaning.mjs`, `shared/mesh-quality.mjs` — P2 STL cleaning + contract C.
- `shared/variable-property.mjs`, `shared/pulsatile.mjs`, `shared/nozzle-anchor.mjs`, `shared/bodydonor-contract.mjs` — P2 transport/pulsatile/anchors.
- `shared/surrogate.mjs` — P3 online 0D regression surrogate (TEC peak ≤10%, inference <100 ms).
- `shared/inverse-optimize.mjs` — P3 inverse optimization (inner surrogate search + outer 0D recheck).
- `shared/test-bolus.mjs` — P3 Test Bolus calibration.
- `shared/field-surrogate.mjs` — P3 FNO + residual U-Net 3D field surrogate.
- `shared/acquisition-protocol.mjs` — P3 discrete OEM acquisition protocols (R-R mode as a discrete factor).
- `shared/p3-pipeline.mjs` — P3 pipeline orchestrator.
- `shared/image-quality.mjs` — research-only SNR/noise, CNR, and anatomy-window assessment.
- `shared/evidence-export.mjs` — JSON/Markdown/CSV evidence export of the current computation.
- `shared/cfd-reference.mjs` — P5 containerized CFD contract, receipts, and real-field training seam (browser-safe; Node artifacts load via `shared/cfd-reference-node.mjs`).
- `container/p5/` — P5 OpenFOAM arm64 stack, straight-tube case, and receipt extraction.
- `shared/i18n.mjs` — shared zh/en dictionary and translator.
- `web/` — local interactive Web UI.
- `miniprogram/` — WeChat Mini Program shell/adaptor only.
- `test/` — anchor, property, differential, i18n, calibration, imaging-remodel, published-TEC regression, P1/P2/P3, and headless render tests.
- `docs/verification.md` — verify-loop, gate isolation, and diff-triggered checklist.

## Calibration and physics limitations

The HU registry is partially sourced: literature/vendor-data estimates are traceable but not locally phantom-validated, while unsourced conditions remain explicit illustrative placeholders. It must be replaced or locally validated before external research-validation or clinical claims. The 0D model is a transparent research approximation. It does not establish clinical accuracy, predict an individual patient, or replace injector, radiology, or clinical judgment.
