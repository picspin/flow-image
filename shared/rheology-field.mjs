/*
 * Platform-neutral rheology banner model.
 *
 * The reference hero drives its visual with a spring-damper pointer model and a
 * shear-rate regime, all inline in a full-screen page. The non-visual half of
 * that behaviour — mode definitions, the shear-rate curve, and the pointer
 * integration — lives here so it can be pinned without a browser, and so the web
 * banner and any future Mini Program canvas share one definition.
 *
 * Nothing here touches calculation state: the banner is decoration only.
 */

export const RHEOLOGY_FIELD_VERSION = "rheology-field-v1";

/**
 * The three visual forms, wireframe first. `wireOpacity` / `surfaceOpacity` are
 * the steady-state targets the renderer lerps toward, so the switch animates
 * instead of snapping. Wireframe leads with the topology lines and keeps the
 * liquid surface subtle underneath; hybrid reveals more of the surface.
 */
export const BANNER_MODES = Object.freeze([
  Object.freeze({ id: "wireframe", labelKey: "banner.modeWireframe", wireOpacity: 0.88, surfaceOpacity: 0.06 }),
  Object.freeze({ id: "hybrid", labelKey: "banner.modeHybrid", wireOpacity: 0.24, surfaceOpacity: 1 }),
  Object.freeze({ id: "liquid", labelKey: "banner.modeLiquid", wireOpacity: 0, surfaceOpacity: 1 })
]);

export const DEFAULT_BANNER_MODE = "wireframe";

const MODE_BY_ID = Object.freeze(Object.fromEntries(BANNER_MODES.map((mode) => [mode.id, mode])));

/** Resolve a mode by id, or null when the id is unknown. */
export function getBannerMode(id) { return MODE_BY_ID[id] ?? null; }

/**
 * The mode `step` positions away from `fromId`, wrapping at both ends. An
 * unknown origin resolves to the default mode rather than producing undefined.
 */
export function nextBannerMode(fromId, step) {
  if (!MODE_BY_ID[fromId]) return DEFAULT_BANNER_MODE;
  const index = BANNER_MODES.findIndex((mode) => mode.id === fromId);
  const count = BANNER_MODES.length;
  const target = ((index + step) % count + count) % count;
  return BANNER_MODES[target].id;
}

/**
 * Non-Newtonian shear response: η_eff ~ γ^(n-1) with n > 1, approximated by a
 * smoothstep on the shear rate. Slow movement stays near 0 (viscous drag);
 * fast movement saturates at 1 (shear thickening). Higher stiffness activates
 * thickening at a lower speed, so it is a multiplier on the rate, not the band.
 */
export function shearFactor(speed, stiffness) {
  const rate = Math.max(0, speed) * stiffness;
  const t = Math.min(1, Math.max(0, (rate - 0.06) / (1.35 - 0.06)));
  return t * t * (3 - 2 * t);
}

/**
 * A fresh pointer state. All fields are plain numbers so the state survives a
 * structured clone and compares byte-for-byte between runs.
 */
export function createRheologyState() {
  return {
    targetX: 0, targetY: 0,
    springX: 0, springY: 0,
    springVelX: 0, springVelY: 0,
    trailX: 0, trailY: 0,
    rawSpeed: 0, smoothSpeed: 0, speedVel: 0,
    pulseEnergy: 0
  };
}

/** Register pointer motion: accumulate instantaneous shear rate and retarget. */
export function pointerMotion(state, x, y, deltaX, deltaY) {
  const instant = Math.hypot(deltaX, deltaY);
  return {
    ...state,
    targetX: x, targetY: y,
    rawSpeed: Math.min(state.rawSpeed + instant * 14.5, 3.6)
  };
}

/** Fire the click pulse (a viscoelastic shock wave) and add its shear energy. */
export function pulseBurst(state) {
  return { ...state, pulseEnergy: 1, rawSpeed: Math.min(state.rawSpeed + 1.4, 3.6) };
}

/**
 * Advance one frame of the spring-damper pointer model. `dt` is clamped by the
 * caller so a backgrounded tab cannot diverge the integration. The viscoelastic
 * trail lerps behind the spring centre, and shear energy relaxes through its own
 * critically-damped spring so a fast stroke lingers like a thick liquid.
 */
export function stepRheology(state, dt, { viscosity = 0.68, stiffness = 1.45 } = {}) {
  const step = Math.min(Math.max(dt, 0), 0.05);
  const visc = Math.max(0.05, viscosity);
  const stiff = Math.max(0.05, stiffness);

  const springK = 14 + stiff * 10;
  const dampingC = 4.5 + visc * 6.2;
  const ax = (state.targetX - state.springX) * springK - state.springVelX * dampingC;
  const ay = (state.targetY - state.springY) * springK - state.springVelY * dampingC;
  const springVelX = state.springVelX + ax * step;
  const springVelY = state.springVelY + ay * step;
  const springX = state.springX + springVelX * step;
  const springY = state.springY + springVelY * step;

  // Higher viscosity lengthens the trail (a slower lerp toward the spring centre).
  const trailLerp = 1 - Math.exp(-step * (5.2 / (0.65 + visc)));
  const trailX = state.trailX + (springX - state.trailX) * trailLerp;
  const trailY = state.trailY + (springY - state.trailY) * trailLerp;

  // Residual shear energy relaxes like a viscous liquid rather than snapping off.
  const rawSpeed = state.rawSpeed * Math.exp(-step * (4.8 / (0.55 + visc * 0.75)));
  const speedAcc = (rawSpeed - state.smoothSpeed) * 18 - state.speedVel * (5 + visc * 4.5);
  const speedVel = state.speedVel + speedAcc * step;
  const smoothSpeed = Math.max(0, state.smoothSpeed + speedVel * step);

  const pulseEnergy = Math.max(0, state.pulseEnergy - step * (0.68 / (0.6 + visc * 0.5)));

  return {
    targetX: state.targetX, targetY: state.targetY,
    springX, springY, springVelX, springVelY,
    trailX, trailY,
    rawSpeed, smoothSpeed, speedVel,
    pulseEnergy
  };
}

/**
 * What the render loop should do this frame. Keeping the decision here means the
 * fallback, reduced-motion, and visibility rules are testable without a DOM.
 */
export function bannerRenderPolicy({ hasWebGL = true, reducedMotion = false, documentHidden = false, intersecting = true } = {}) {
  if (!hasWebGL) return "fallback";
  if (reducedMotion) return "static";
  if (documentHidden || !intersecting) return "paused";
  return "animate";
}
