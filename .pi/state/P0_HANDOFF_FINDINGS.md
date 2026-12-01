# P0 handoff findings — 0D hemodynamics sandbox

**Status:** implemented, locally committed, and locally verified.  
**Commits:** `fc9eb97` (P0 web sandbox), `142bef2` (handoff findings), `32b0f80` (zh/en i18n), `8e9f6f5` (i18n handoff note), `4990a15` (headless teardown fix)  
**Remote actions:** none (no push, no merge).  
**Research-use status:** all UI and documentation surfaces label the prototype as research-only / not clinical decision support.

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
   - `npm run verify`: **PASS**. It runs 35 tests total — 21 main, 5 property, 2 differential, 6 i18n, 1 headless — plus both CCTA/CTPA smoke paths.
   - Pinned pressure checks passed: 20G catheter-only H–P **23.9 psi ±2%**; local loss approximately **19 psi** (20G) and **66 psi** (22G).
   - Browser QA: local UI loaded without console errors; inverse candidate and apply flow were manually exercised.

## Important limitations / follow-up gates

- HU calibration values are conspicuously marked **illustrative placeholders**. They must be replaced by versioned PCCT-CdTe/EID phantom/literature calibration before external or research-validation claims.
- This is a code-invariant verification suite, **not clinical validation**. Published CCTA/CTPA TEC/AIF reference curve digitization and quantitative error gates (TTP ≤2 s; peak ≤15%) remain open.
- The current 0D model has no recirculation or individual-patient calibration fit; these are deliberately out of P0’s minimal four-compartment scope.
- Only fully verified density entries appear in the interactive selector. To expose catalog entries such as Omnipaque/Iomeron/Xenetix/Optiray, first fill their source-verified density endpoints in the catalog; do not interpolate them.
- A genuine Mini Program build/bundle is still needed once an AppID/account and toolchain are available. It must retain the shared engine rather than fork its physics.
- The browser gate is now automated: `test/headless.test.js` drives real headless Chrome over CDP. It skips cleanly where Chrome is absent, so a machine without Chrome still runs the rest of the suite.

## File map

- `README.md` — run steps, architecture, constraints.
- `shared/zero-d.mjs` — shared physics/data contract.
- `shared/i18n.mjs` — shared zh/en dictionary and translator.
- `web/` — local Web UI.
- `miniprogram/` — non-blocking scaffold.
- `test/` — unit, property, differential, i18n, and headless render tests.
- `scripts/smoke.mjs` / `scripts/serve.mjs` — E2E smoke and local host.
- `docs/verification.md` — gates, verify-loop records, and diff-triggered checklist.
