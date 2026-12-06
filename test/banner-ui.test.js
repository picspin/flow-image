import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { DICTIONARY, LOCALES } from "../shared/i18n.mjs";

const ROOT = join(import.meta.dirname, "..");
const read = (...parts) => readFileSync(join(ROOT, ...parts), "utf8");

test("flow banner: local Three.js mesh is wired with accessible fallbacks", () => {
  const html = read("web", "index.html");
  const app = read("web", "app.mjs");

  assert.ok(existsSync(join(ROOT, "web", "vendor", "three.module.min.js")), "Three.js must be vendored for offline banner use");
  assert.ok(existsSync(join(ROOT, "web", "flow-banner.mjs")), "the banner effect must be isolated from calculation rendering");
  assert.match(html, /<canvas id="flow-banner-canvas"/);
  assert.match(app, /mountFlowBanner/);

  const banner = read("web", "flow-banner.mjs");
  assert.match(banner, /import\("\.\/vendor\/three\.module\.min\.js"\)/, "the banner must load the local vendor module");
  assert.doesNotMatch(banner, /https?:\/\//, "the banner must not need a runtime CDN");
  assert.match(banner, /prefers-reduced-motion/, "reduced-motion must use the CSS fallback");
  assert.match(banner, /pointermove/, "pointer movement must perturb the field");
  assert.match(banner, /requestAnimationFrame/, "the mesh field must animate while visible");
  assert.match(banner, /WebGLRenderingContext|webgl/, "WebGL absence must leave the fallback intact");
});

test("flow banner: the topological wireframe is the primary effect form", () => {
  const html = read("web", "index.html");
  const banner = read("web", "flow-banner.mjs");
  const css = read("web", "styles.css");

  // A high-subdivision mesh with a wireframe overlay, wireframe by default.
  assert.match(banner, /wireframe/, "the banner must build a wireframe overlay");
  assert.match(html, /data-banner-mode="wireframe"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-banner-mode="wireframe"/, "wireframe must be the default mode button");
  // Light Radix banner, not a dark full-page takeover.
  assert.doesNotMatch(css, /flow-banner[^}]*background:\s*#0[0-9a-f]{5}/i, "the banner must keep the light theme");
  assert.match(css, /\.flow-banner\s*\{[^}]*linear-gradient/, "the banner keeps its light gradient");
});

test("flow banner: the reference rheology shaders and dual-layer mesh are ported verbatim", () => {
  const banner = read("web", "flow-banner.mjs");

  // The reference names, ported rather than re-implemented.
  assert.match(banner, /float snoise\(vec3 v\)/, "the reference 3D simplex noise must be ported");
  assert.match(banner, /vec2 curlNoise2D\(vec2 p, float t\)/, "the reference curl noise must be ported");
  assert.match(banner, /vec2 evaluateRheologyField\(vec2 xy\)/, "the reference rheology height field must be ported");
  assert.match(banner, /displacedNormal|tangentX/, "the reference finite-difference normals must be ported");
  assert.match(banner, /uniform float uViscosity/, "the reference rheology uniforms must be ported");

  // The reference dual-layer geometry: 256x256 surface under a 128x128 wireframe.
  assert.match(banner, /PlaneGeometry\(\s*planeWidth\s*,\s*planeHeight\s*,\s*256\s*,\s*256\s*\)/, "the surface must keep the reference 256x256 subdivision");
  assert.match(banner, /PlaneGeometry\(\s*planeWidth\s*,\s*planeHeight\s*,\s*128\s*,\s*128\s*\)/, "the wireframe overlay must keep the reference 128x128 subdivision");
  assert.match(banner, /planeWidth\s*=\s*14\.5/, "the reference plane width must be preserved");
  assert.match(banner, /planeHeight\s*=\s*10\.5/, "the reference plane height must be preserved");

  // The shear-rate rheology terms survive the port.
  for (const term of ["shearFactor", "capillaryRipple", "ridge", "pulseWave", "viscousWell", "trailWake"]) {
    assert.match(banner, new RegExp(term), `the ${term} rheology term must be ported`);
  }
  // Spring-damper pointer physics with a viscoelastic trail, from the shared model.
  assert.match(banner, /stepRheology/, "the pointer physics must come from the shared rheology model");
});

test("flow banner: the ported palette is light and the copy keeps the Flow-Image font stack", () => {
  const banner = read("web", "flow-banner.mjs");
  const css = read("web", "styles.css");

  // The dark hero palette is gone; the crest is dark indigo on a light field.
  assert.doesNotMatch(banner, /0a0a0f/i, "the reference dark hero background must not survive the port");
  assert.doesNotMatch(banner, /AdditiveBlending/, "additive blending is invisible on a light banner");
  assert.match(banner, /uColorDeep[^\n]*#[0-9a-fA-F]{6}/, "the deep tone must be an explicit light banner colour");
  assert.match(banner, /uColorCrest[^\n]*#[0-9a-fA-F]{6}/, "the crest must be an explicit dark indigo");

  // The banner copy uses the app font stack, not the reference Inter styling.
  assert.doesNotMatch(css, /font-family:[^;}]*Inter/, "the banner must not adopt the reference Inter font");
  assert.match(css, /\.flow-banner-kicker\s*\{[^}]*font-family:\s*var\(--mono\)/, "the kicker must use the app mono token");
});

test("banner copy covers the current injection-enhancement scenarios without internal phase labels", () => {
  for (const locale of LOCALES) {
    const copy = DICTIONARY[locale];
    assert.match(copy["hero.lede"], /CT/i, `${locale}: hero must name CT injection enhancement`);
    assert.match(copy["hero.scopeCompartments"], /头颈|head-neck/i, `${locale}: scope must include head-neck targets`);
    assert.match(copy["hero.scopeCompartments"], /肝|liver/i, `${locale}: scope must include liver targets`);
    for (const key of ["card.cfdHint", "guide.cfd", "p5.heading", "p5.lede", "p5.boundary", "p6.heading", "p6.lede"]) {
      assert.doesNotMatch(copy[key], /\bP[56]\b/, `${locale}.${key} must describe its content instead of an internal phase label`);
    }
  }
});

test("banner mode switch labels exist in both locales", () => {
  for (const locale of LOCALES) {
    for (const key of ["banner.kicker", "banner.modeAria", "banner.modeWireframe", "banner.modeHybrid", "banner.modeLiquid"]) {
      assert.equal(typeof DICTIONARY[locale][key], "string", `${locale}.${key} must exist`);
      assert.ok(DICTIONARY[locale][key].length > 0, `${locale}.${key} is empty`);
    }
  }
});

test("card navigation is flat and sharp-cornered", () => {
  const css = read("web", "styles.css");
  assert.match(css, /\.crumb\s*\{[^}]*border-radius:\s*0(?:px)?/, "navigation cards must have sharp corners");
  assert.match(css, /\.crumb-index\s*\{[^}]*border-radius:\s*0(?:px)?/, "navigation markers must be square");
  assert.doesNotMatch(css, /\.crumb[^}]*box-shadow/, "navigation cards must not use heavy shadows");
});
