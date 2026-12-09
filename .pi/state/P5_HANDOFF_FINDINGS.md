# P5 handoff findings — containerized 3D CFD second compute layer

> Historical P5 handoff details are retained in repository history; this working-tree update records the current invariant hardening outcome without claiming to replace those prior findings.

## Current invariant hardening round

**Status:** Local worktree only. No remote action, no push, and no secret access.

## Regenerated P5 coupling artifacts

The CCTA 0D AIF was regenerated after the current model-contract changes and two
independent OpenFOAM straight-tube receipts were promoted from validated
container outputs into both `container/p5/` and byte-identical browser copies
under `web/p5/`.

- Mesh: 8,640 cells; zero negative volumes; zero non-manifold edges; `Mesh OK`.
- Mesh extrema: max non-orthogonality `0`; max skewness
  `4.163354635e-14`; minimum volume `1.66666665e-10 m³`.
- Solver: `icoFoam` plus transient scalar transport; 65,000 time steps;
  final residual `5.490290829e-11`; reached end time in both runs.
- Inlet AIF peak: `15.797138 mgI/mL` at `16.0 s`.
- CFD outlet peak: `15.790315815 mgI/mL` at `16.145 s` in both runs;
  peak-time coupling error `0.145 s` (gate: ≤2 s); amplitude difference below
  1% (gate: <1%).
- Runtime: `393.26 s` and `397.79 s`; TEC CSVs are byte-identical.

The fresh-run script validates the current CFD output against the current inlet
and enforces the 1% amplitude coupling threshold. The fixed historical
amplitude baseline is intentionally not used to reject a new model generation;
the committed inlet/receipt pair, cross-run reproducibility and byte-parity
promotion are the durable evidence.

## Invariant framework

`test/invariants.test.js` is a Cartesian executable contract over patient ×
runnable contrast agent × temperature × catheter × rate × imaging condition ×
scenario. It covers mass/determinism, central-pool and CO precedence, pressure
hard-clamp monotonicity, guarded temperature interpolation, HU/attenuation and
calibration provenance, read-only advisory safety, pointwise liver dual input,
and canonical two-search agreement.

The inverse search now preserves surrogate ranking and confidence diagnostics,
but uses the shared exhaustive 0D lattice as the single feasibility and
least-iodine decision. This removes the prior head-neck PCCT ranking mismatch;
all imaging/scenario combinations now agree with the UI optimizer on
feasibility and iodine.

## TBW provenance boundary

TBW is the default basis with the current 15 mL/kg central-pool mapping
(1.05 L at 70 kg). Bae's cited 5.0 L whole-blood / 40 L TBW ratio is
125 mL/kg (8.75 L at 70 kg). These are explicitly distinct. Implementing the
full Bae whole-blood value requires a separately recalibrated four-compartment
transport model, re-pinned 0D anchors and a fresh P5 inlet/receipt round; the
current mapping must not be described as an implementation of the 125 mL/kg
coefficient.

```handoff
target: flow-image:invariants
topic: invariant-hardening-canonical-search-and-p5-coupling
findings: The P5 inlet and two OpenFOAM receipts were regenerated and browser artifacts promoted byte-identically. Both 8640-cell runs have zero negative volume, Mesh OK, 65000 time steps, residual 5.490290829e-11, outlet peak 15.790315815 mgI/mL at 16.145 s, 0.145 s timing error to the 0D inlet, less than 1 percent amplitude mismatch, and byte-identical TEC curves. A Cartesian invariant suite now gates mass/determinism, patient basis and CO precedence, pressure cutoff/monotonicity, no temperature extrapolation, HU/provenance, read-only safety, liver dual input, and canonical all-imaging/all-scenario search agreement. The inverse retains surrogate diagnostics but reports the exhaustive shared 0D lattice result, closing the former head-neck PCCT iodine mismatch. TBW remains 15 mL/kg central-pool mapping (1.05 L at 70 kg); Bae's cited 125 mL/kg whole-blood ratio (8.75 L at 70 kg) is explicitly not implemented and requires separate transport recalibration plus a new P5 round.
```
