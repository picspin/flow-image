# P0 verification framework

## Gate isolation

The checks are deliberately separated so a UI failure cannot disguise a physics failure:

| Gate | Command | Scope |
|---|---|---|
| Unit / anchors | `npm test` | pinned pressure anchors, catalog blanks, data contracts |
| Property | `npm run test:property` | fourth-power scaling, pressure ceiling, nonnegative state |
| Differential | `npm run test:differential` | generic clamp vs closed-form laminar clamp; saline turbulent branch |
| i18n dictionary | `npm run test:i18n` | locale completeness, missing-key gate, interpolation |
| P1 imaging/coupling | `npm run test:p1` | virtual-HU contract, local-mixing + surrogate seam, differential vs 0D-only, transport properties |
| Headless render | `npm run test:headless` | real Chrome: locale toggle switches UI to English and back (incl. the P1 demo) |
| End-to-end smoke | `npm run smoke` | CCTA and CTPA curve generation + pressure gate + P1 chain + cross-vendor demo + case library |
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

With the `stenosis_75` local-mixing geometry the same four curves are attenuated and delayed (EID 120 → 256.28 HU @ 17 s), demonstrating the 0D→3D seam. All HU values are **illustrative placeholders** (`CALIBRATION_STATUS = "illustrative_placeholder"`), enforced by the calibration-guard tests and surfaced in the UI.

### P1 coupling contract and reserved seam

- `computeLocalMixing({aif, geometry, species})` is deterministic (no randomness, no surrogate). Ideal geometries: `straight`, `bifurcation`, `stenosis_50`, `stenosis_75`, `aneurysm`, each parameterized by `delayS`, `dispersionS`, `attenuation`.
- `createSurrogateSeam()` returns a frozen `{route: "undecided", candidates: ["FNO","GNN"], implemented: false}`. **Neither route is built** — the FNO-vs-GNN decision is deferred to P3, and the smoke test asserts `implemented === false`.
- `assertVariablePropertyAvailable()` throws, so the variable-property (viscosity/density) transport reserved for P2 cannot be silently approximated by the passive-scalar path.
- Case library: `generateCaseLibrary({targetCount: 54})` is deterministic (byte-identical on re-run) and every record validates against `p1-case-v1`.

## i18n record

- **Dictionary:** `shared/i18n.mjs` — platform-neutral ESM so the web app and the Mini Program scaffold can import the same strings.
- **Locales:** `zh` (default) and `en`; both define an identical key set (**138 keys each**; enforced by the missing-key gate).
- **Default:** `zh`, overridable by `localStorage["flowline.locale"]`; the persisted value is validated against the registered locales and falls back to the default.
- **Coverage:** every user-visible web string, including the hero, all control labels and option text, chart axis/ticks/target/peak labels, all metric labels and helpers, the variable-property strip, the candidate panel, the three method cards, the footer, and the `aria-label` values, resolves through the dictionary. No hardcoded user-visible string remains in `web/`.
- **Preserved unchanged:** the research-only labels, the calibration placeholder note, and all physics/numeric behavior. The headless check confirms the peak metric still renders as a plain `<number> HU` value in English.
- **Reusable strings:** Mini Program strings (`mp.*`) are included in the same dictionary so the scaffold can adopt them without a fork.

## Headless render gate

`test/headless.test.js` launches `Google Chrome --headless=new` with a temporary profile, serves the app from an ephemeral local port, and drives it over the DevTools Protocol (raw WebSocket, no browser-automation dependency). It asserts:

1. Default locale is `zh` with `document.documentElement.lang === "zh-CN"` and the Chinese research-only status text.
2. Clicking the visible `En` toggle sets locale `en`, switches `<html lang>` to `en`, renders `"Enhancement over time"`, and shows the English research-only text.
3. The chart/ROI label and the peak metric re-render in English while the numeric value is unchanged.
4. `localStorage["flowline.locale"]` is `"en"`, then `"zh"` after toggling back.
5. After the round trip, no `[data-i18n]` node is left empty.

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
- Any new or changed user-visible string → add the key to **both** locales in `shared/i18n.mjs`; the missing-key gate fails on a one-sided key, and the headless gate fails on an untranslated `[data-i18n]` node.
- Locale toggle / persistence → headless render gate (round trip and `localStorage` assertions).
- Mini Program adapter → verify import is still from `shared/zero-d.mjs` and `shared/i18n.mjs`, not a forked calculator or dictionary.

## Limits

This P0/P1 suite confirms code-level invariants, not clinical validity. The P1 local-mixing stage is a deterministic lumped transport kernel on parameterized ideal geometries — **not** a CFD solve — and the four-condition HU curves are produced from **illustrative placeholder** calibration. Published TEC/AIF reference curves, a real 3D solve (or the P3 surrogate), phantom/literature HU calibration, and a browser automation gate remain required before any clinical-research validation claim. Neither the FNO nor the GNN surrogate route is implemented (reserved seam only); variable-property (viscosity/density) transport is reserved for P2.
