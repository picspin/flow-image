import test from "node:test";
import assert from "node:assert/strict";

// Red-first sentinel for the reworked banner. The reference hero's rheology
// behaviour (spring-damper pointer physics, shear-rate regimes, viscoelastic
// trail, click pulse, mode switching) is extracted into a platform-neutral
// module so the non-visual behaviour can be pinned without a browser.
import {
  BANNER_MODES, DEFAULT_BANNER_MODE, RHEOLOGY_FIELD_VERSION,
  bannerRenderPolicy, createRheologyState, getBannerMode, nextBannerMode,
  shearFactor, stepRheology
} from "../shared/rheology-field.mjs";

test("rheology field: three-mode switch with the topological wireframe as default", () => {
  assert.equal(RHEOLOGY_FIELD_VERSION, "rheology-field-v1");
  assert.equal(BANNER_MODES.length, 3, "the banner exposes three visual modes");
  assert.deepEqual(BANNER_MODES.map((mode) => mode.id), ["wireframe", "hybrid", "liquid"]);
  assert.equal(DEFAULT_BANNER_MODE, "wireframe", "the topological wireframe is the default form");
  assert.equal(getBannerMode(DEFAULT_BANNER_MODE).id, "wireframe");
  assert.equal(getBannerMode("nope"), null, "an unknown mode resolves to null rather than throwing");
});

test("rheology field: wireframe leads and the liquid surface stays subtle underneath", () => {
  const wire = getBannerMode("wireframe");
  assert.ok(wire.wireOpacity > 0.6, "wireframe mode must lead with the topology lines");
  assert.ok(wire.surfaceOpacity < 0.2, "the liquid surface must stay subtle under the wireframe");
  assert.equal(getBannerMode("liquid").wireOpacity, 0, "liquid mode drops the wireframe entirely");
  const hybrid = getBannerMode("hybrid");
  assert.ok(hybrid.surfaceOpacity > wire.surfaceOpacity, "hybrid reveals more of the surface than wireframe");
  assert.ok(hybrid.wireOpacity < wire.wireOpacity, "hybrid keeps the wireframe quieter than wireframe mode");
});

test("rheology field: the mode targets are the reference hero's values", () => {
  // Ported straight from the reference `modeConfigs`, with wireframe promoted to
  // the default so the topology lines lead.
  assert.deepEqual(
    BANNER_MODES.map((mode) => [mode.id, mode.surfaceOpacity, mode.wireOpacity]),
    [["wireframe", 0.06, 0.88], ["hybrid", 1, 0.24], ["liquid", 1, 0]]
  );
});

test("rheology field: mode cycling wraps in both directions", () => {
  assert.equal(nextBannerMode("wireframe", 1), "hybrid");
  assert.equal(nextBannerMode("liquid", 1), "wireframe", "forward wraps to the first mode");
  assert.equal(nextBannerMode("wireframe", -1), "liquid", "backward wraps to the last mode");
  assert.equal(nextBannerMode("nope", 1), DEFAULT_BANNER_MODE, "an unknown origin falls back to the default");
});

test("rheology field: shear factor is monotone, saturates, and scales with stiffness", () => {
  assert.equal(shearFactor(0, 1.45), 0, "no motion is pure viscous drag");
  assert.ok(shearFactor(0.02, 1.45) < 0.05, "slow movement stays in the viscous regime");
  assert.ok(shearFactor(5, 1.45) > 0.98, "fast movement saturates shear thickening");
  let previous = -1;
  for (const speed of [0, 0.05, 0.1, 0.2, 0.4, 0.8, 1.6]) {
    const value = shearFactor(speed, 1.45);
    assert.ok(value >= previous, "the shear factor must never decrease with speed");
    previous = value;
  }
  assert.ok(shearFactor(0.3, 2.8) > shearFactor(0.3, 0.4), "higher stiffness activates thickening sooner");
});

test("rheology field: spring-damper converges to the target and is deterministic", () => {
  const run = () => {
    let state = { ...createRheologyState(), targetX: 1, targetY: -0.5 };
    for (let index = 0; index < 400; index += 1) state = stepRheology(state, 1 / 60, { viscosity: 0.68, stiffness: 1.45 });
    return state;
  };
  const first = run();
  const second = run();
  assert.deepEqual(first, second, "identical inputs must produce an identical state");
  assert.ok(Math.abs(first.springX - 1) < 0.02, "the spring must settle on the target");
  assert.ok(Math.abs(first.springY + 0.5) < 0.02);
  for (const [key, value] of Object.entries(first)) assert.ok(Number.isFinite(value), `${key} must stay finite`);
});

test("rheology field: higher viscosity damps the response (non-Newtonian drag)", () => {
  const overshoot = (viscosity) => {
    let state = { ...createRheologyState(), targetX: 1 };
    let peak = 0;
    for (let index = 0; index < 300; index += 1) {
      state = stepRheology(state, 1 / 60, { viscosity, stiffness: 1.45 });
      peak = Math.max(peak, state.springX);
    }
    return peak;
  };
  assert.ok(overshoot(1.5) < overshoot(0.15), "viscous damping must reduce the overshoot");
});

test("rheology field: the viscoelastic trail lags the spring centre", () => {
  let state = { ...createRheologyState(), targetX: 1 };
  state = stepRheology(state, 1 / 60, { viscosity: 0.68, stiffness: 1.45 });
  assert.ok(state.trailX < state.springX, "the trail must lag behind the spring position");
  assert.ok(state.trailX > 0, "the trail must still advance toward the target");
});

test("rheology field: shear energy rises then relaxes and the click pulse decays", () => {
  let state = { ...createRheologyState(), rawSpeed: 2.4, pulseEnergy: 1 };
  let peak = 0;
  for (let index = 0; index < 30; index += 1) {
    state = stepRheology(state, 1 / 60, { viscosity: 0.68, stiffness: 1.45 });
    peak = Math.max(peak, state.smoothSpeed);
  }
  assert.ok(peak > 0.5, "a fast stroke must build shear energy");
  for (let index = 0; index < 600; index += 1) state = stepRheology(state, 1 / 60, { viscosity: 0.68, stiffness: 1.45 });
  assert.ok(state.smoothSpeed < 0.05, "shear energy must relax once the pointer stops");
  assert.ok(state.pulseEnergy < 0.01 && state.pulseEnergy >= 0, "the click pulse must decay to zero and never go negative");
});

test("rheology field: render policy covers fallback, reduced motion, pause, and animation", () => {
  assert.equal(bannerRenderPolicy({ hasWebGL: false }), "fallback", "no WebGL leaves the CSS fallback");
  assert.equal(bannerRenderPolicy({ reducedMotion: true }), "static", "reduced motion gets a single static frame");
  assert.equal(bannerRenderPolicy({ documentHidden: true }), "paused");
  assert.equal(bannerRenderPolicy({ intersecting: false }), "paused", "off-screen work is paused");
  assert.equal(bannerRenderPolicy({}), "animate");
});
