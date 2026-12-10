# Flow-Image invariant contract

**Scope.** This document is the research-sandbox invariant contract for the
four-compartment 0D engine, its two protocol searches, imaging conversion, and
its straight-tube P5 coupling. It is not a claim of clinical validation.
`npm run test:invariants` is a mandatory verification gate and deliberately
runs a Cartesian grid over patient × runnable contrast agent × temperature ×
catheter × rate × imaging condition × scenario rather than a handful of
nominal examples.

## Executable invariants

| Invariant | Contract | Executable evidence |
|---|---|---|
| Mass conservation | All compartment masses and concentrations remain finite/non-negative; instantaneous retained tracer mass never exceeds injected iodine. Transport is an open, four-CSTR chain, so departed aortic tracer is intentionally not recirculated. | `test/invariants.test.js` grid test; `test/property.test.js` mass bound; `shared/zero-d.mjs` `transportStep()` |
| Monotonicity | TBW/LBW/BSA reported blood-volume bases and their normalized transport capacities strictly increase with weight; L1 iodine ceiling never decreases; pressure never falls as requested flow rises; effective flow is non-decreasing until the cap. | `test/invariants.test.js`; `test/weight-scaling.test.js`; `test/property.test.js` |
| Determinism and immutability | Frozen nested inputs produce byte-identical 0D output; no caller input is modified. The inverse report, surrogate training set, evidence export, and P5 reference report are deterministic. | `test/invariants.test.js`; P2/P3/P5 deterministic suites |
| Pressure hard gate | Every contrast and saline phase uses the solved hydraulic pressure. If requested pressure exceeds 300 psi, bisection finds an effective rate at or below the cap; no soft derating is used. | `test/invariants.test.js`; `test/zero-d.test.js`; `test/differential.test.js` |
| Temperature | Properties may be linearly interpolated only inside published 20–37 °C endpoints; missing endpoints or extrapolation throw. UI display calls the same guarded interpolation. | `test/invariants.test.js`; `shared/zero-d.mjs` `interpolateTemperature()` |
| HU and attenuation | `HU = concentration × condition slope × attenuation × acquisition factor`; zero concentration is zero HU and HU is strictly increasing in concentration. Attenuation stays in `[0.65, 1]` and never rises with body size. | `test/invariants.test.js`; `test/p1-property.test.js` |
| Safety isolation | Safety is a frozen, advisory, post-solve view of the same pressure and effective rate. It cannot modify the phase plan, pressure, transport curve, or feasibility physics. | `test/invariants.test.js`; `test/p7-injection-safety.test.js` |
| Calibration provenance | Every discrete imaging condition maps one-to-one to a versioned calibration record. All remain `validated: false`; sourced records are literature/vendor estimates, all others are explicit placeholders. | `test/invariants.test.js`; `test/calibration-records.test.js` |
| Liver dual input | Liver ROI is pointwise `0.22 × arterial + 0.78 × portal`; weights sum to one. Passing its internal gates never promotes its literature-estimate provenance. | `test/invariants.test.js`; `test/p6-liver-dual-input.test.js` |
| Search alignment | `optimizeProtocol()` and `solveInverse()` share the 3–6 mL/s, 0.5 mL/s rate lattice; 20–90 mL, 1 mL volume lattice; 70 s evaluation duration; caller imaging; evaluation HU band; pressure gate; and patient-weight iodine ceiling. The full forward lattice is the single canonical feasibility/least-iodine decision; the surrogate supplies only rank diagnostics and uncertainty. | `test/invariants.test.js`; `test/weight-scaling.test.js` |
| 0D–P5 coupling | The generated CCTA 0D inlet table must match the committed table within 1e-3 mgI/mL; a peak-time shift above 2 s or amplitude mismatch fails coupling. Two real container receipts must agree within 1%. Browser artifacts are promoted from the same receipts. | `test/p5-cfd.test.js`; `test/p5-differential.test.js`; `scripts/check-fresh-cfd.mjs` |

## Patient basis and L1 CO

The default `cbvBasis` is **TBW**; **LBW** and **BSA** remain explicit
alternatives. TBW implements Bae's **5.0 L whole blood / 40 L total body
water** reference (US 5,583,902; cited alongside Bae, Heiken, Brink,
*Radiology* 1998;207:647–655): **125 mL/kg whole blood**, or **8.75 L at
70 kg**. LBW is **847.8 mL** at the 70 kg reference and BSA is **1199.0 mL**
for the 175 cm reference male.

The four-CSTR equations model a calibrated *transport capacity*, not an
anatomical total-blood-volume partition. TBW continues to report Bae whole
blood, but its transport capacity is now deliberately shared with the saturated
James/Boer LBW curve:
`V_transport,TBW = V_transport,LBW = 15.0 × LBW_JamesBoer(weight height sex)`.
Thus the 70 kg / 175 cm reference male reports **8750 mL** whole blood while
transporting through **847.8 mL**; at 110 kg the transport pool is **1056.4
mL**, not the retired linear-TBW value of 1650 mL. BSA retains its existing
reported-volume transport parameterization. This is an explicit
reparameterization, not a claim that all reported whole blood occupies the four
serial CSTR compartments.

The default demographic L1 CO prior is Bae/Guyton allometry:
`CO = 36.36 × H(in)^0.725 × W(lb)^0.425 mL/min`, with the Bae age factor
`1 − 0.008 × (age − 30)` above age 30, bounded to 2.5–8.5 L/min. At the
70 kg / 175 cm / 60 y reference it is **5.0608 L/min**. Measured and
Test-Bolus calibrated CO remain authoritative. LVOT/VTI is not implemented:
it is a future L2 option only when contemporaneous ultrasound is available,
where `SV = LVOT area × VTI` and `CO = SV × heart rate`.

## Physics assumptions and provenance

| Class | Constants / equations | Status and source |
|---|---|---|
| Physical form | Mass balance, Hagen–Poiseuille `8μLQ/(πr⁴)`, Reynolds number, Darcy–Weisbach kinetic head, local-loss `Kρv²/2`, dilute linear iodine→HU conversion | Governing/engineering forms; their inputs still carry uncertainty. |
| Empirical literature/vendor | James/Boer LBW, Mosteller BSA, Bae/Guyton CO allometry and age factor, contrast density/viscosity endpoints, ACR/BD safety values, calibration source records, liver 25/75 flow literature | Traceable but not locally validated; see `shared/calibration-registry.mjs`, `shared/liver-dual-input.mjs`, and agent catalog records. |
| Model choices | Bae TBW whole-blood 125 mL/kg reporting basis; saturated James/Boer LBW 15 mL/kg four-CSTR transport capacity shared by TBW and LBW; four-compartment fractions 0.16/0.44/0.16/0.24; 300 psi injector gate; `K=1.86`; 1 mL/0.5 mL/s protocol lattice; 0.25 s time step | Explicit research-model choices, not clinical prescribing values. |
| Placeholder / unsourced | Most discrete imaging records, attenuation law, noise penalty, anatomy CNR thresholds, liver delay/dispersion/attenuation parameters | Kept visibly labeled as illustrative or literature-estimate; never silently promoted to validation. |

## Precision and sensitivity report

The required local sensitivity is reported as an elasticity
`E(Y, θ) = Δlog(Y) / Δlog(θ)` using ±10% central perturbations; for threshold
variables (pressure clamp, 1 mL volume and 0.5 mL/s rate lattices), report the
two one-sided values and feasibility flip. The executed deterministic screen
identifies calibration slope and body-size attenuation as the dose-sensitive
terms in warm standard-catheter CCTA/head-neck cases; pressure changes only the
selected protocol at the cold, viscous, narrow-catheter clamp boundary. CTPA's
primary sensitivity is instead the 20 mL lower volume bound relative to its
narrow upper HU band. The next research run must add Morris screening and
Sobol decomposition before claiming a quantitative uncertainty interval.

**Canonical inverse/UI differential, 70 kg reference patient, warmed Ultravist
370, 4 s plateau, shared grid:** CCTA, head-neck CTA, and CTPA were rerun after
the saturated-TBW transport change across PCCT CdTe 70 keV, EID wide-detector
120/80 kVp, and PCCT deep-silicon 70 keV. The exhaustive UI and inverse routes
agree exactly on feasibility and iodine for every combination. CCTA is feasible
at **8.88–14.43 gI** (PCCT 70: 10.73; EID 120: 14.43); head-neck CTA is feasible
at **8.14–12.95 gI** (PCCT 70: 9.99; EID 120: 12.95); CTPA remains infeasible
for all four conditions under its 225–275 HU band and 20 mL minimum, with a
7.40 gI nearest diagnostic candidate. Feasible CCTA/head-neck
surrogate-versus-authoritative-forward peak-HU relative error is **0.107–2.087%**,
below the 10% gate. The liver dual-input kernel remains outside the
peak-surrogate training domain; CTPA has no feasible inverse solution, so
neither receives a feasible-solution surrogate-precision claim.

**Current deterministic counterfactual findings, 110 kg warmed Ultravist 370
under the shared grid:** The TBW report is 13.75 L but the saturated transport
pool is **1056.4 mL**, shared with LBW and replacing the retired 1650 mL
linear-TBW pool. This change lowers CCTA's canonical dose versus the prior
linear-TBW result (PCCT 70: 21.83 → **14.80 gI**; EID 120: 30.71 → **20.72 gI**).

| Scenario | HU band | Calibration / attenuation contribution | Pressure contribution | Root cause / current result |
|---|---:|---|---|---|
| CCTA | 325–375 | PCCT 70: 14.80 gI at 5.5 mL/s × 40 mL; EID 120: 20.72 gI at 6.0 mL/s × 56 mL. The 25 vs 32 HU/(mgI/mL) slope plus EID attenuation remains a 5.92 gI difference. | 20G/37 °C does not bind; cold high-viscosity contrast through 22G can bind at 300 psi. | **Primary: device/energy calibration slope and attenuation; saturation removes the prior linear-TBW dose inflation.** |
| Head-neck CTA | 300–420 | PCCT 70: 12.95 gI; EID 120: 18.50 gI. Carotid kernel attenuation is near identity, preserving the slope/attenuation difference. | Warm 20G is nonbinding; cold narrow catheter retains the clamp cliff. | **Primary: slope and attenuation; secondary pressure only at clamp.** |
| CTPA | 225–275 | PCCT 70 remains infeasible; EID 120 becomes feasible at 8.14 gI (3.0 mL/s × 22 mL, 250.11 HU). | Standard 20G does not bind at this rate. | **The 20 mL lower-volume lattice remains the governing discrete constraint; saturation moves the EID 120 feasibility boundary.** |

Noise does **not** currently add a direct iodine term: image-quality noise/CNR is
reported but not a hard optimizer constraint. Thus the TDC concentration and
ROI timing are unchanged by tube voltage; peak HU changes through the selected
`HU/(mgI/mL)` slope, while noise changes CNR only. The EID placeholder policy
is explicitly anchored to the sourced 120 kVp 25 HU/(mgI/mL) record so the
neighbouring placeholder values are monotone (110 kVp > 120 kVp > 130 kVp),
not the prior inconsistent 21.42 < 25 > 15.86 sequence. 110 and 130 kVp remain
illustrative placeholders pending phantom or vendor calibration. Any future
noise-to-dose coupling must quantify a separate CNR constraint instead of
attributing it to the current dose solver. This is a known boundary, not a
clinical claim.

## Audit findings and boundaries

1. The current 0D model is **Bae-inspired**, reduced, and open-loop—not Bae's
full recirculating PBPK system. It is calibrated against published TEC anchors,
not a local phantom or patient cohort.
2. The saline high-Re branch uses a Blasius switch at Re=4000. Contrast stays
on the P0 specified Poiseuille branch; low-viscosity high-Re contrast is a
known scope limitation to validate before extending the pressure model.
3. Calibration slopes, attenuation factors, and noise penalties are the main
likely dose drivers in warm standard-catheter CCTA/head-neck simulations. The
pressure limiter becomes dominant only at the cold/high-viscosity/narrow-gauge
clamp knee. This locates the high-dose root cause at concrete model components,
not at the CO prior.
4. P5 is a straight, idealized tube. Its solver receipt validates coupling and
reproducibility only; it does not validate patient geometry or clinical dose.
The saturated-TBW transport change regenerated the P5 inlet table and two
fresh OpenFOAM receipts, promoted byte-identically into the browser. The
measured inlet peak is **17.918890 mgI/mL at 14.5 s**; each outlet TEC peaks at
**17.905882267 mgI/mL at 14.867 s**, a **0.367 s** timing error and **0.072590%**
amplitude error. Both 8,640-cell meshes passed with zero negative volumes and
final residual **5.455544434e-11**; run times were **380.78 s** and **387.82 s**,
and their TEC CSV files are byte-identical.
