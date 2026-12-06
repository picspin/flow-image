/*
 * Decorative Flow-Image banner. This is a strip-sized, light-theme port of
 * docs/reference-rheology-hero.html: its shader and field mechanics are kept
 * intact, while the full-screen dark presentation is deliberately excluded.
 * The calculation page never depends on this module.
 */

import {
  DEFAULT_BANNER_MODE, bannerRenderPolicy, createRheologyState, getBannerMode,
  pointerMotion, pulseBurst, stepRheology
} from "../shared/rheology-field.mjs";

const REDUCED_MOTION = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
const VISCOSITY = 0.68;
const STIFFNESS = 1.45;

function canUseWebGL(canvas) {
  try {
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch { return false; }
}

/**
 * Mount the reference rheology field as a bounded light Flow-Image banner.
 * Its HTML/CSS remains the complete semantic fallback where WebGL is absent.
 */
export async function mountFlowBanner() {
  const host = document.querySelector(".flow-banner");
  const canvas = document.getElementById("flow-banner-canvas");
  const modes = document.getElementById("flow-banner-modes");
  if (!host || !canvas) return { active: false, reason: "missing" };

  const initialPolicy = bannerRenderPolicy({ hasWebGL: canUseWebGL(canvas), reducedMotion: REDUCED_MOTION?.matches });
  if (initialPolicy === "fallback") return { active: false, reason: "fallback" };

  let THREE;
  try {
    // Pinned local vendor module: no runtime CDN dependency.
    THREE = await import("./vendor/three.module.min.js");
  } catch { return { active: false, reason: "module" }; }

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 1.25));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, -1.55, 6.2);
  camera.lookAt(0, 0.1, 0);

  // Reference plane dimensions and high-density two-layer topology mesh.
  const planeWidth = 14.5;
  const planeHeight = 10.5;
  const uniforms = {
    uTime: { value: 0 },
    uViscosity: { value: VISCOSITY },
    uStiffness: { value: STIFFNESS },
    // Light banner palette: pale surface under a dark indigo topology.
    uColorDeep: { value: new THREE.Color("#e8eefb") },
    uColorCrest: { value: new THREE.Color("#312e81") },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uMouseTrail: { value: new THREE.Vector2(0, 0) },
    uMouseDelta: { value: new THREE.Vector2(0, 0) },
    uMouseVelocity: { value: 0 },
    uPulse: { value: 0 },
    uPlaneSize: { value: new THREE.Vector2(planeWidth, planeHeight) },
    uSurfaceOpacity: { value: getBannerMode(DEFAULT_BANNER_MODE).surfaceOpacity },
    uWireOpacity: { value: getBannerMode(DEFAULT_BANNER_MODE).wireOpacity }
  };

  // Direct port of the reference vertex shader. Only its surrounding scene,
  // canvas extent, and palette are adapted for the Flow-Image banner strip.
  const vertexShader = /* glsl */ `
    uniform float uTime;
    uniform float uViscosity;
    uniform float uStiffness;
    uniform vec2 uMouse;
    uniform vec2 uMouseTrail;
    uniform vec2 uMouseDelta;
    uniform float uMouseVelocity;
    uniform float uPulse;
    uniform vec2 uPlaneSize;

    varying vec3 vNormal;
    varying vec3 vWorldPos;
    varying float vElevation;
    varying float vShear;
    varying vec2 vUv;

    vec4 permute(vec4 x) {
      return mod(((x * 34.0) + 1.0) * x, 289.0);
    }
    vec4 taylorInvSqrt(vec4 r) {
      return 1.79284291400159 - 0.85373472095314 * r;
    }

    float snoise(vec3 v) {
      const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
      const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
      vec3 i  = floor(v + dot(v, C.yyy));
      vec3 x0 = v - i + dot(i, C.xxx);
      vec3 g = step(x0.yzx, x0.xyz);
      vec3 l = 1.0 - g;
      vec3 i1 = min(g.xyz, l.zxy);
      vec3 i2 = max(g.xyz, l.zxy);
      vec3 x1 = x0 - i1 + C.xxx;
      vec3 x2 = x0 - i2 + C.yyy;
      vec3 x3 = x0 - D.yyy;
      i = mod(i, 289.0);
      vec4 p = permute(permute(permute(
                 i.z + vec4(0.0, i1.z, i2.z, 1.0))
               + i.y + vec4(0.0, i1.y, i2.y, 1.0))
               + i.x + vec4(0.0, i1.x, i2.x, 1.0));
      float n_ = 1.0 / 7.0;
      vec3 ns = n_ * D.wyz - D.xzx;
      vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
      vec4 x_ = floor(j * ns.z);
      vec4 y_ = floor(j - 7.0 * x_);
      vec4 x = x_ * ns.x + ns.yyyy;
      vec4 y = y_ * ns.x + ns.yyyy;
      vec4 h = 1.0 - abs(x) - abs(y);
      vec4 b0 = vec4(x.xy, y.xy);
      vec4 b1 = vec4(x.zw, y.zw);
      vec4 s0 = floor(b0) * 2.0 + 1.0;
      vec4 s1 = floor(b1) * 2.0 + 1.0;
      vec4 sh = -step(h, vec4(0.0));
      vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
      vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
      vec3 p0 = vec3(a0.xy, h.x);
      vec3 p1 = vec3(a0.zw, h.y);
      vec3 p2 = vec3(a1.xy, h.z);
      vec3 p3 = vec3(a1.zw, h.w);
      vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
      p0 *= norm.x;
      p1 *= norm.y;
      p2 *= norm.z;
      p3 *= norm.w;
      vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
      m = m * m;
      return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
    }

    vec2 curlNoise2D(vec2 p, float t) {
      float eps = 0.08;
      float n1 = snoise(vec3(p.x, p.y + eps, t));
      float n2 = snoise(vec3(p.x, p.y - eps, t));
      float n3 = snoise(vec3(p.x + eps, p.y, t));
      float n4 = snoise(vec3(p.x - eps, p.y, t));
      float a = (n1 - n2) / (2.0 * eps);
      float b = (n3 - n4) / (2.0 * eps);
      return vec2(a, -b);
    }

    vec2 evaluateRheologyField(vec2 xy) {
      vec2 mouseWorld = uMouse * (uPlaneSize * 0.46);
      vec2 trailWorld = uMouseTrail * (uPlaneSize * 0.46);
      vec2 toMouse = xy - mouseWorld;
      float dist = length(toMouse);
      float trailDist = length(xy - trailWorld);
      float shearRate = uMouseVelocity * uStiffness;
      float shearFactor = smoothstep(0.06, 1.35, shearRate);
      float warpEnvelope = exp(-dist * dist * 0.24);
      vec2 curl = curlNoise2D(xy * 0.32, uTime * 0.22);
      vec2 warpedXY = xy
        + curl * (0.28 + shearFactor * 0.55 * warpEnvelope)
        - uMouseDelta * (1.35 * warpEnvelope * uStiffness);
      float flowSpeed = mix(0.28, 0.11, clamp(uViscosity * 0.65, 0.0, 1.0));
      float baseWave1 = snoise(vec3(warpedXY * 0.28, uTime * flowSpeed));
      float baseWave2 = snoise(vec3(warpedXY * 0.62 + curl * 0.35, uTime * flowSpeed * 1.45 + 7.3));
      float viscousBase = (baseWave1 * 0.52 + baseWave2 * 0.22);
      float broadSigma = mix(2.2, 3.3, clamp(uViscosity, 0.2, 1.4));
      float viscousWell = exp(-(dist * dist) / (2.0 * broadSigma * broadSigma));
      float trailWake = exp(-(trailDist * trailDist) / (2.0 * (broadSigma * 0.85) * (broadSigma * 0.85)));
      float lowSpeedDeform = (-0.58 * viscousWell + 0.34 * trailWake) * (1.0 - shearFactor * 0.45) * (0.65 + uViscosity * 0.45);
      float tightDecay = exp(-dist * mix(0.55, 0.95, clamp(uStiffness * 0.4, 0.0, 1.0)));
      float rippleFreq = mix(5.2, 10.5, clamp(uStiffness * 0.45, 0.0, 1.0));
      float capillaryRipple = sin(dist * rippleFreq - uTime * 10.5) * tightDecay;
      float ridge = 1.0 - abs(snoise(vec3(warpedXY * 1.35, uTime * 0.85)));
      ridge = pow(clamp(ridge, 0.0, 1.0), 2.4) * tightDecay;
      float highSpeedDeform = shearFactor * (capillaryRipple * 0.48 + ridge * 0.72) * (0.7 + uStiffness * 0.35);
      float pulseWave = 0.0;
      if (uPulse > 0.001) {
        float pulseRadius = (1.0 - uPulse) * 9.5;
        float ringDist = dist - pulseRadius;
        float ringEnv = exp(-(ringDist * ringDist) * 1.6) * uPulse;
        pulseWave = sin(ringDist * 6.5) * ringEnv * 0.65 * (0.7 + uStiffness * 0.25);
      }
      float totalHeight = viscousBase + lowSpeedDeform + highSpeedDeform + pulseWave;
      float localShearIntensity = clamp(shearFactor * tightDecay * 1.55 + abs(pulseWave) * 1.2, 0.0, 1.0);
      return vec2(totalHeight, localShearIntensity);
    }

    void main() {
      vUv = uv;
      vec2 fieldCenter = evaluateRheologyField(position.xy);
      float h = fieldCenter.x;
      float localShear = fieldCenter.y;
      // Direct reference finite difference normal reconstruction.
      float eps = 0.045;
      float hx = evaluateRheologyField(position.xy + vec2(eps, 0.0)).x;
      float hy = evaluateRheologyField(position.xy + vec2(0.0, eps)).x;
      vec3 tangentX = vec3(eps, 0.0, hx - h);
      vec3 tangentY = vec3(0.0, eps, hy - h);
      vec3 displacedNormal = normalize(cross(tangentX, tangentY));
      vec3 displacedPosition = position + vec3(0.0, 0.0, h);
      vec4 worldPosition = modelMatrix * vec4(displacedPosition, 1.0);
      vWorldPos = worldPosition.xyz;
      vNormal = normalize(mat3(modelMatrix) * displacedNormal);
      vElevation = h;
      vShear = localShear;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `;

  // Reference fragment structure with only dark-hero color choices changed to
  // a pale liquid surface and dark indigo wireframe for a light app banner.
  const surfaceFragmentShader = /* glsl */ `
    uniform vec3 uColorDeep;
    uniform vec3 uColorCrest;
    uniform float uSurfaceOpacity;
    varying vec3 vNormal;
    varying vec3 vWorldPos;
    varying float vElevation;
    varying float vShear;
    varying vec2 vUv;
    void main() {
      vec3 N = normalize(vNormal);
      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 keyLightDir = normalize(vec3(0.45, 0.72, 0.85));
      vec3 rimLightDir = normalize(vec3(-0.75, -0.35, 0.55));
      float diffKey = max(dot(N, keyLightDir), 0.0);
      float diffRim = max(dot(N, rimLightDir), 0.0);
      vec3 halfVec = normalize(keyLightDir + V);
      float shininess = mix(26.0, 96.0, vShear);
      float spec = pow(max(dot(N, halfVec), 0.0), shininess);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
      float heightMix = smoothstep(-0.75, 0.95, vElevation);
      vec3 midTone = mix(uColorDeep, uColorCrest, heightMix * 0.72 + diffKey * 0.28);
      vec3 metallicSilver = mix(uColorCrest, vec3(0.86, 0.91, 1.0), 0.68);
      vec3 color = mix(uColorDeep, midTone, 0.52);
      color += uColorCrest * diffRim * 0.12;
      color += metallicSilver * fresnel * (0.12 + vShear * 0.16);
      color += metallicSilver * spec * (0.10 + vShear * 0.20);
      color += mix(uColorCrest, vec3(0.75, 0.85, 1.0), 0.45) * vShear * 0.12;
      float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x)
                     * smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
      color = mix(uColorDeep, color, 0.35 + edgeFade * 0.65);
      gl_FragColor = vec4(color, uSurfaceOpacity);
    }
  `;

  const wireframeFragmentShader = /* glsl */ `
    uniform vec3 uColorDeep;
    uniform vec3 uColorCrest;
    uniform float uWireOpacity;
    varying vec3 vNormal;
    varying vec3 vWorldPos;
    varying float vElevation;
    varying float vShear;
    varying vec2 vUv;
    void main() {
      if (uWireOpacity <= 0.005) discard;
      vec3 N = normalize(vNormal);
      vec3 V = normalize(cameraPosition - vWorldPos);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.2);
      float heightGlow = smoothstep(-0.6, 0.85, vElevation);
      vec3 silverTint = mix(uColorCrest, vec3(0.28, 0.32, 0.58), 0.28);
      vec3 wireColor = mix(uColorCrest * 0.75, silverTint, heightGlow * 0.6 + vShear * 0.6 + fresnel * 0.4);
      float edgeFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x)
                     * smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
      float alpha = uWireOpacity * (0.28 + heightGlow * 0.45 + vShear * 0.55) * edgeFade;
      gl_FragColor = vec4(wireColor, clamp(alpha, 0.0, 0.95));
    }
  `;

  // Direct reference topology density: 256x256 liquid plus 128x128 wireframe.
  const surfaceGeometry = new THREE.PlaneGeometry(planeWidth, planeHeight, 256, 256);
  const surfaceMaterial = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: surfaceFragmentShader,
    uniforms,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide
  });
  const surfaceMesh = new THREE.Mesh(surfaceGeometry, surfaceMaterial);
  surfaceMesh.rotation.x = -0.34;
  scene.add(surfaceMesh);

  const wireGeometry = new THREE.PlaneGeometry(planeWidth, planeHeight, 128, 128);
  const wireMaterial = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: wireframeFragmentShader,
    uniforms,
    wireframe: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending
  });
  const wireMesh = new THREE.Mesh(wireGeometry, wireMaterial);
  wireMesh.rotation.x = surfaceMesh.rotation.x;
  wireMesh.position.z = 0.015;
  scene.add(wireMesh);

  let state = createRheologyState();
  let modeId = DEFAULT_BANNER_MODE;
  let frame = 0;
  let visible = true;
  let disposed = false;
  let lastFrame = performance.now();
  let lastPointer = null;

  function resize() {
    const rect = host.getBoundingClientRect();
    renderer.setSize(Math.max(1, Math.round(rect.width)), Math.max(1, Math.round(rect.height)), false);
    camera.aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 1.25));
  }
  function pointerPosition(event) {
    const rect = host.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * 2 - 1,
      y: -((event.clientY - rect.top) / rect.height * 2 - 1)
    };
  }
  function perturb(event) {
    const point = pointerPosition(event);
    const deltaX = lastPointer ? point.x - lastPointer.x : 0;
    const deltaY = lastPointer ? point.y - lastPointer.y : 0;
    state = pointerMotion(state, point.x, point.y, deltaX, deltaY);
    lastPointer = point;
  }
  function triggerPulse(event) {
    if (event.target.closest("button")) return;
    perturb(event);
    state = pulseBurst(state);
  }
  function setMode(next) {
    const mode = getBannerMode(next);
    if (!mode) return;
    modeId = mode.id;
    for (const button of modes?.querySelectorAll("[data-banner-mode]") ?? []) {
      button.setAttribute("aria-pressed", String(button.dataset.bannerMode === modeId));
    }
  }
  function render(now) {
    if (disposed) return;
    const policy = bannerRenderPolicy({
      hasWebGL: true,
      reducedMotion: REDUCED_MOTION?.matches,
      documentHidden: document.hidden,
      intersecting: visible
    });
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;
    if (policy !== "paused") {
      if (policy === "animate") state = stepRheology(state, dt, { viscosity: VISCOSITY, stiffness: STIFFNESS });
      const mode = getBannerMode(modeId);
      const modeLerp = policy === "static" ? 1 : 1 - Math.exp(-dt * 8);
      uniforms.uSurfaceOpacity.value += (mode.surfaceOpacity - uniforms.uSurfaceOpacity.value) * modeLerp;
      uniforms.uWireOpacity.value += (mode.wireOpacity - uniforms.uWireOpacity.value) * modeLerp;
      uniforms.uTime.value += policy === "animate" ? dt : 0;
      uniforms.uMouse.value.set(state.springX, state.springY);
      uniforms.uMouseTrail.value.set(state.trailX, state.trailY);
      uniforms.uMouseDelta.value.set(state.springVelX * 0.12, state.springVelY * 0.12);
      uniforms.uMouseVelocity.value = state.smoothSpeed;
      uniforms.uPulse.value = state.pulseEnergy;
      camera.position.x += (state.springX * 0.35 - camera.position.x) * (1 - Math.exp(-dt * 2.5));
      camera.position.y += (-1.55 + state.springY * 0.25 - camera.position.y) * (1 - Math.exp(-dt * 2.5));
      camera.lookAt(0, 0.1, 0);
      renderer.render(scene, camera);
    }
    if (!REDUCED_MOTION?.matches) frame = requestAnimationFrame(render);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  const intersectionObserver = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }, { threshold: 0.01 });
  intersectionObserver.observe(host);
  host.addEventListener("pointermove", perturb, { passive: true });
  host.addEventListener("pointerleave", () => { lastPointer = null; });
  host.addEventListener("pointerdown", triggerPulse, { passive: true });
  for (const button of modes?.querySelectorAll("[data-banner-mode]") ?? []) {
    button.addEventListener("click", () => setMode(button.dataset.bannerMode));
  }
  resize();
  host.classList.add("flow-banner--webgl");
  modes?.removeAttribute("hidden");
  if (REDUCED_MOTION?.matches) render(performance.now());
  else frame = requestAnimationFrame(render);

  return {
    active: true,
    mode: () => modeId,
    setMode,
    // Read-only test handle; it reports display state but carries no calculation state.
    snapshot: () => ({
      mode: modeId,
      shear: uniforms.uMouseVelocity.value,
      pulse: uniforms.uPulse.value,
      pointerX: uniforms.uMouse.value.x,
      pointerY: uniforms.uMouse.value.y,
      wireOpacity: uniforms.uWireOpacity.value,
      surfaceOpacity: uniforms.uSurfaceOpacity.value
    }),
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      surfaceGeometry.dispose();
      wireGeometry.dispose();
      surfaceMaterial.dispose();
      wireMaterial.dispose();
      renderer.dispose();
      modes?.setAttribute("hidden", "");
      host.classList.remove("flow-banner--webgl");
    }
  };
}
