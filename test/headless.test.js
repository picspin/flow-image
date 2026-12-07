import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { createSandboxServer } from "../scripts/serve.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolve once the child process has actually exited, or after timeoutMs. */
function waitForExit(child, timeoutMs = 10000) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); resolve(); };
    const timer = setTimeout(done, timeoutMs);
    child.once("exit", done);
  });
}

/**
 * Stop Chrome and wait for it to fully exit before its profile is removed.
 * `kill()` only signals; Chrome keeps flushing the profile (and its helper
 * processes) for a moment afterwards, which is what made a bare `rmSync`
 * intermittently fail with ENOTEMPTY. Retry the removal to tolerate any
 * remaining write activity, and never fail the test on cleanup alone.
 */
async function removeProfileDir(dir) {
  if (!dir) return;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try { rmSync(dir, { recursive: true, force: true }); return; }
    catch (error) { if (error.code !== "ENOTEMPTY" && error.code !== "EBUSY" && error.code !== "ENOENT") throw error; }
    await sleep(100 * (attempt + 1));
  }
}

const CHROME = process.env.CHROME_BIN ?? [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/chromium"
].find(existsSync);

function startStaticServer() {
  const server = createSandboxServer({ pagesDir: process.env.FLOW_PAGES_DIR });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

async function waitForDebugger(port, launchError, deadlineMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < deadlineMs) {
    const failure = launchError();
    if (failure) throw new Error(failure);
    try { const res = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) }); if (res.ok) return; } catch { /* not ready */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Chrome DevTools endpoint did not become ready");
}

/** Minimal CDP client over a single page target WebSocket. */
function connectCdp(wsUrl) {
  const socket = new WebSocket(wsUrl);
  const pending = new Map();
  let nextId = 1;
  const ready = new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error("Could not open Chrome CDP WebSocket")); });
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject, timer } = pending.get(data.id); pending.delete(data.id);
      clearTimeout(timer);
      data.error ? reject(new Error(data.error.message)) : resolve(data.result);
    }
  };
  socket.onclose = () => {
    for (const { reject, timer, method } of pending.values()) {
      clearTimeout(timer);
      reject(new Error(`Chrome disconnected during ${method}`));
    }
    pending.clear();
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Chrome CDP timed out: ${method}`));
    }, 15000);
    pending.set(id, { resolve, reject, timer, method });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  return { ready, send, evaluate, close: () => socket.close() };
}

test("browser E2E: bilingual navigation, simulation input and saved evidence CSV", { timeout: 90000 }, async (t) => {
  if (!CHROME || !existsSync(CHROME)) {
    assert.ok(!process.env.CI && !process.env.CHROME_BIN, "Chrome is required; set CHROME_BIN to a working executable");
    t.skip("Chrome not installed locally");
    return;
  }

  const { server, port: appPort } = await startStaticServer();
  const profile = mkdtempSync(join(tmpdir(), "flowline-chrome-"));
  const debugPort = 9333 + Math.floor(Math.random() * 400);
  const chrome = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-gpu", "--hide-scrollbars",
    ...(process.getuid?.() === 0 || process.env.FLOW_CI_ISOLATED_CHROME === "1" ? ["--no-sandbox"] : [])
  ], { stdio: ["ignore", "ignore", "pipe"] });
  let chromeStderr = "";
  let chromeSpawnError;
  chrome.on("error", error => { chromeSpawnError = error; });
  chrome.stderr.setEncoding("utf8");
  chrome.stderr.on("data", chunk => { chromeStderr = (chromeStderr + chunk).slice(-8000); });

  let cdp;
  try {
    await waitForDebugger(debugPort, () => {
      if (chromeSpawnError) return `Could not launch Chrome: ${chromeSpawnError.message}`;
      if (chrome.exitCode !== null || chrome.signalCode !== null) {
        return `Chrome exited before CDP was ready (${chrome.exitCode ?? chrome.signalCode})`;
      }
      return null;
    });
    const appUrl = `http://127.0.0.1:${appPort}/${process.env.FLOW_PAGES_DIR ? "flow-image/" : ""}`;
    const target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(appUrl)}`, { method: "PUT" })).json();
    cdp = connectCdp(target.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    // Poll the loaded document, avoiding a race with Chrome's initial target load.
    const nav = await cdp.send("Page.navigate", { url: appUrl });
    assert.ok(!nav.errorText, nav.errorText);
    let loaded = false;
    for (let i = 0; i < 100 && !loaded; i += 1) {
      await sleep(100);
      try {
        loaded = await cdp.evaluate(`location.href === ${JSON.stringify(appUrl)} && document.readyState === 'complete' && Boolean(globalThis.__flowline)`);
      } catch (error) {
        if (!/context|navigat/i.test(error.message)) throw error;
      }
    }
    assert.ok(loaded, "sandbox document did not load and initialize");
    if (process.env.FLOW_PAGES_DIR) {
      const files = ["p5/receipt.json", "p5/cfd-tec.csv", "p5/receipt-run2.json", "p5/inlet-aif.table"];
      for (const path of files) assert.equal((await fetch(new URL(path, appUrl))).status, 200, path);
      assert.equal((await fetch(new URL("/shared/zero-d.mjs", appUrl))).status, 404, "must not rely on origin root");
    }


    // The page must render offline from vendored WOFF2 assets: no Google Fonts
    // request is permitted after a clean navigation, and the browser must load
    // local font resources from this app's static server.
    await new Promise((r) => setTimeout(r, 120));
    const fontResources = await cdp.evaluate("performance.getEntriesByType('resource').map((entry) => entry.name).filter((url) => /fonts\\.(?:googleapis|gstatic)\\.com/i.test(url))");
    assert.deepEqual(fontResources, [], `no Google Fonts request is allowed: ${fontResources.join(", ")}`);
    const fontFaces = await cdp.evaluate("document.fonts.ready.then(() => [...document.fonts].filter((face) => ['DM Sans', 'IBM Plex Mono'].includes(face.family.replaceAll('\\\"', '') )).map((face) => ({ family: face.family, status: face.status, weight: face.weight })))");
    assert.ok(fontFaces.some((face) => face.family.includes("DM Sans") && face.status === "loaded"), "vendored DM Sans must load offline");
    assert.ok(fontFaces.some((face) => face.family.includes("IBM Plex Mono") && face.status === "loaded"), "vendored IBM Plex Mono must load offline");

    // Wait for the module to finish wiring the UI.
    let ready = false;
    for (let i = 0; i < 60 && !ready; i += 1) {
      ready = await cdp.evaluate("Boolean(globalThis.__flowline)");
      if (!ready) await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(ready, "app module did not initialize");

    // The banner is presentation-only: it stays outside the calculation workbench,
    // tolerates WebGL absence, and labels its local mesh art as decorative.
    assert.equal(await cdp.evaluate("document.getElementById('flow-banner-canvas').getAttribute('aria-hidden')"), "true");
    assert.ok(await cdp.evaluate("document.querySelector('.flow-banner') !== null"), "flow banner must render");
    assert.equal(await cdp.evaluate("document.querySelector('#flow-banner-canvas').closest('#controls')"), null, "banner must not enter calculation controls");
    assert.match(await cdp.evaluate("document.querySelector('.flow-banner-kicker').textContent"), /非牛顿流变拓扑场/);
    const modeIds = await cdp.evaluate("[...document.querySelectorAll('[data-banner-mode]')].map((button) => button.dataset.bannerMode)");
    assert.deepEqual(modeIds, ["wireframe", "hybrid", "liquid"], "the banner must expose its three mesh forms");
    assert.equal(await cdp.evaluate("document.querySelector('[data-banner-mode=wireframe]').getAttribute('aria-pressed')"), "true", "wireframe starts as the primary banner form");
    // The headless test starts Chrome with GPU disabled, so it can exercise the
    // documented fallback. A WebGL-capable browser additionally exposes the mode
    // control and must switch forms without touching the calculation workbench.
    const modesAvailable = await cdp.evaluate("!document.getElementById('flow-banner-modes').hidden");
    if (modesAvailable) {
      assert.equal(await cdp.evaluate("globalThis.__flowlineBanner.snapshot().mode"), "wireframe", "the banner must start in wireframe");
      await cdp.evaluate("document.querySelector('[data-banner-mode=liquid]').click()");
      assert.equal(await cdp.evaluate("document.querySelector('[data-banner-mode=liquid]').getAttribute('aria-pressed')"), "true", "the liquid form can be selected");
      assert.equal(await cdp.evaluate("globalThis.__flowlineBanner.snapshot().mode"), "liquid");
      await cdp.evaluate("document.querySelector('[data-banner-mode=wireframe]').click()");
      assert.equal(await cdp.evaluate("document.querySelector('[data-banner-mode=wireframe]').getAttribute('aria-pressed')"), "true", "the wireframe form can be restored");
      // A fast pointer sweep plus a click must move the interaction centre and
      // leave a decaying shear/pulse signature, proving the field is interactive.
      const before = await cdp.evaluate("globalThis.__flowlineBanner.snapshot()");
      await cdp.evaluate("(() => { const host = document.querySelector('.flow-banner'); const box = host.getBoundingClientRect(); for (let i = 0; i <= 18; i += 1) host.dispatchEvent(new PointerEvent('pointermove', { clientX: box.left + box.width * (0.2 + i * 0.035), clientY: box.top + box.height * 0.5, bubbles: true })); host.dispatchEvent(new PointerEvent('pointerdown', { clientX: box.left + box.width * 0.7, clientY: box.top + box.height * 0.5, bubbles: true })); })()");
      await new Promise((r) => setTimeout(r, 120));
      const after = await cdp.evaluate("globalThis.__flowlineBanner.snapshot()");
      assert.ok(Math.abs(after.pointerX - before.pointerX) > 0.01, "pointer movement must move the interaction centre");
      assert.ok(after.shear > 0 || after.pulse > 0, "a fast sweep and click must leave a shear or pulse signature");
    }

    // Default language is Chinese, with the research-only label present.
    assert.equal(await cdp.evaluate("globalThis.__flowline.getLocale()"), "zh");
    assert.equal(await cdp.evaluate("document.documentElement.lang"), "zh-CN");
    const zhHeading = await cdp.evaluate("document.getElementById('curve-heading').textContent");
    const zhStatus = await cdp.evaluate("document.querySelector('.status span:last-child').textContent");
    assert.match(zhHeading, /强化/, `expected Chinese heading, saw: ${zhHeading}`);
    assert.match(zhStatus, /研究原型/);
    assert.match(zhStatus, /不得用于临床决策/);
    assert.equal(await cdp.evaluate("document.getElementById('locale-zh').getAttribute('aria-pressed')"), "true");
    // Product name is Flow-Image / 流体成像 everywhere user-visible.
    assert.equal(await cdp.evaluate("document.querySelector('.brand span:nth-child(2)').textContent"), "Flow-Image");
    assert.match(await cdp.evaluate("document.title"), /Flow-Image/);
    assert.match(await cdp.evaluate("document.querySelector('footer span').textContent"), /Flow-Image/);

    // Five-card breadcrumb navigation: one pane visible at a time, home default.
    const cardIds = await cdp.evaluate("[...document.querySelectorAll('.crumb')].map((c) => c.dataset.card)");
    assert.deepEqual(cardIds, ["home", "imaging", "quality", "cfd", "protocol"], "five breadcrumb cards in order");
    assert.equal(await cdp.evaluate("globalThis.__flowline.getCard()"), "home", "the default card is home");
    const visiblePanes = await cdp.evaluate("[...document.querySelectorAll('.card-pane[data-card]')].filter((p) => !p.hidden).map((p) => p.dataset.card)");
    assert.deepEqual(visiblePanes, ["home"], "exactly one pane is visible at a time");
    // The imaging card pairs the condition table and the curves side by side.
    await cdp.evaluate("globalThis.__flowline.showCard('imaging')");
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(await cdp.evaluate("globalThis.__flowline.getCard()"), "imaging");
    const imagingPanes = await cdp.evaluate("[...document.querySelectorAll('.card-pane[data-card]')].filter((p) => !p.hidden).map((p) => p.dataset.card)");
    assert.deepEqual(imagingPanes, ["imaging"]);
    assert.equal(await cdp.evaluate("document.querySelectorAll('#pane-imaging .card-split > *').length"), 2, "the imaging pane must pair two panels");
    // Clicking a breadcrumb switches the pane.
    await cdp.evaluate("document.querySelector('.crumb[data-card=\"cfd\"]').click()");
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(await cdp.evaluate("globalThis.__flowline.getCard()"), "cfd", "clicking a crumb switches the card");
    assert.equal(await cdp.evaluate("document.querySelector('#pane-cfd #p5-cfd')") !== null, true, "the CFD card merges P5 and P6");
    // Keyboard arrows wrap around the five cards.
    await cdp.evaluate("document.querySelector('.crumb[data-card=\"home\"]').click()");
    await cdp.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))");
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(await cdp.evaluate("globalThis.__flowline.getCard()"), "protocol", "left arrow wraps from home to the last card");
    await cdp.evaluate("document.querySelector('.crumb[data-card=\"home\"]').click()");
    await new Promise((r) => setTimeout(r, 40));

    // Snapshot selection + numbers before switching, to prove i18n changes text only.
    const zhAgent = await cdp.evaluate("document.getElementById('agent').value");
    const zhCtType = await cdp.evaluate("document.getElementById('ct-type').value");
    const zhEnergyIndex = await cdp.evaluate("document.getElementById('tube-voltage').value");
    const zhEnergyOut = await cdp.evaluate("document.getElementById('tube-voltage-out').textContent");
    const zhPeak = await cdp.evaluate("document.querySelector('.metric strong').textContent");
    assert.equal(zhAgent, "ultravist_370", "default agent must remain Ultravist 370");
    assert.equal(zhCtType, "pcct_cdte", "default CT type must be CdTe PCCT");
    assert.equal(await cdp.evaluate("document.getElementById('imaging')"), null, "the merged imaging selector must be removed");

    // Tube voltage / energy is an INDEPENDENT discrete control: its own slider,
    // separate from the CT-type selector, with a realistic multi-value ladder.
    assert.equal(await cdp.evaluate("document.getElementById('tube-voltage').type"), "range", "energy control must be a slider");
    assert.equal(await cdp.evaluate("document.getElementById('tube-voltage').step"), "1", "slider steps are discrete");
    assert.equal(zhEnergyOut, "70keV", "default PCCT CdTe energy must be 70 keV");
    // Five detector types, PCCT CdZnTe among them (its own material, not merged with CdTe).
    const ctTypeIds = await cdp.evaluate("[...document.getElementById('ct-type').options].map((o) => o.value)");
    assert.deepEqual(ctTypeIds, ["eid_wide_detector", "eid_dual_source", "pcct_cdte", "pcct_cdznte", "pcct_deep_silicon"]);
    // PCCT ladder is the 40..190 keV range in 10 keV increments: 16 discrete stops.
    assert.equal(await cdp.evaluate("document.getElementById('tube-voltage').max"), "15", "PCCT ladder must expose 16 keV stops");
    // Switching to an EID type swaps the ladder to kVp without touching the selector's role.
    await cdp.evaluate("(() => { const s = document.getElementById('ct-type'); s.value = 'eid_wide_detector'; s.dispatchEvent(new Event('change')); })()");
    await new Promise((r) => setTimeout(r, 60));
    assert.match(await cdp.evaluate("document.getElementById('tube-voltage-out').textContent"), /kVp$/, "EID ladder must display kVp");
    assert.equal(await cdp.evaluate("document.getElementById('tube-voltage').max"), "7", "EID ladder must expose 8 kVp stops (70-140 in 10 kVp steps)");
    await cdp.evaluate("(() => { const s = document.getElementById('ct-type'); s.value = 'pcct_cdte'; s.dispatchEvent(new Event('change')); })()");
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(await cdp.evaluate("document.getElementById('tube-voltage-out').textContent"), "70keV", "restoring CdTe PCCT restores the keV ladder");

    // P1 cross-vendor demo renders: four HU curves, four table rows, localized stage.
    assert.equal(await cdp.evaluate("document.querySelectorAll('#p1-chart path').length"), 4, "P1 chart must draw four HU curves");
    assert.equal(await cdp.evaluate("document.querySelectorAll('#p1-table-body tr').length"), 4, "P1 table must have four condition rows");
    const zhStage = await cdp.evaluate("document.getElementById('p1-stage').textContent");
    assert.match(zhStage, /仅 0D/, `expected Chinese 0D stage, saw: ${zhStage}`);
    assert.match(await cdp.evaluate("document.getElementById('p1-heading').textContent"), /四种成像条件/);

    // Straight-tube reference panel renders its CFD gates without exposing an internal phase label.
    assert.match(await cdp.evaluate("document.getElementById('p5-heading').textContent"), /直管 3D 流动/);
    assert.doesNotMatch(await cdp.evaluate("document.getElementById('p5-heading').textContent"), /P5/);
    assert.ok((await cdp.evaluate("document.querySelectorAll('#p5-cfd .p2-figure').length")) >= 5, "straight-tube CFD gate figures must render");

    // P7 item 3: the local-validation panels are scoped to the scenario. Under
    // the default CCTA scenario the liver panel is hidden and the coronary
    // bifurcation panel is shown.
    assert.equal(await cdp.evaluate("document.getElementById('p6-liver').hidden"), true, "CCTA must not show the liver panel");
    assert.equal(await cdp.evaluate("document.getElementById('p6-liver').innerHTML.trim()"), "", "CCTA must not carry liver content");
    assert.equal(await cdp.evaluate("document.getElementById('p6-bifurcation').hidden"), false, "CCTA shows its coronary bifurcation panel");
    assert.ok((await cdp.evaluate("document.querySelectorAll('#p6-bifurcation .p2-figure').length")) >= 3, "the bifurcation panel must render its receipt figures");
    assert.equal(await cdp.evaluate("document.getElementById('p6-references').hidden"), true, "CCTA cites nothing so the reference list must be hidden");
    // Switching to liver CTA flips the scope: liver shown, bifurcation/stenosis hidden.
    await cdp.evaluate("(() => { const s = document.getElementById('scenario'); s.value = 'abdominal_liver_cta'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(await cdp.evaluate("document.getElementById('p6-liver').hidden"), false, "liver CTA must show the liver panel");
    assert.equal(await cdp.evaluate("document.getElementById('p6-bifurcation').hidden"), true, "liver CTA must not show the coronary bifurcation panel");
    assert.equal(await cdp.evaluate("document.getElementById('p6-stenosis').hidden"), true, "liver CTA must not show the stenosis panel");
    assert.match(await cdp.evaluate("document.getElementById('p6-liver').textContent"), /门静脉/, "the liver panel must render its dual-input figures");
    assert.equal(await cdp.evaluate("document.querySelectorAll('#p6-liver sup.cite').length") >= 1, true, "the liver estimate must carry a citation marker");
    assert.equal(await cdp.evaluate("document.getElementById('p6-references').hidden"), false, "liver CTA shows the reference list");
    assert.ok((await cdp.evaluate("document.querySelectorAll('#reference-list li').length")) >= 3, "the reference list must render its anchors");
    // Restore CCTA for the remaining checks.
    await cdp.evaluate("(() => { const s = document.getElementById('scenario'); s.value = 'ccta'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await new Promise((r) => setTimeout(r, 80));

    // SNR / noise layer renders: the anatomy window and per-condition quality.
    assert.match(await cdp.evaluate("document.getElementById('iq-heading').textContent"), /SNR/);
    assert.ok((await cdp.evaluate("document.querySelectorAll('#iq-summary .p2-figure').length")) >= 4, "SNR summary figures must render");
    assert.equal(await cdp.evaluate("document.querySelectorAll('#iq-table-body tr').length"), 64, "every registered condition must be scored for SNR");
    // Unsuitable conditions are folded: they are in the DOM but hidden until the
    // toggle is used, so the page body is not dominated by a long failing list.
    const folded = await cdp.evaluate("document.querySelectorAll('#iq-table-body tr.iq-folded').length");
    assert.ok(folded > 0, "the SNR table must fold its unsuitable conditions");
    assert.equal(await cdp.evaluate("document.querySelectorAll('#iq-table-body tr.iq-folded:not([hidden])').length"), 0, "folded rows must start hidden");
    const toggleLabel = await cdp.evaluate("document.getElementById('iq-toggle').textContent");
    assert.match(toggleLabel, /展开 \d+ 项/, `toggle must name the folded count, saw: ${toggleLabel}`);
    await cdp.evaluate("document.getElementById('iq-toggle').click()");
    assert.equal(await cdp.evaluate("document.querySelectorAll('#iq-table-body tr.iq-folded:not([hidden])').length"), folded, "the toggle must reveal every folded row");
    assert.equal(await cdp.evaluate("document.getElementById('iq-toggle').getAttribute('aria-expanded')"), "true");
    await cdp.evaluate("document.getElementById('iq-toggle').click()");
    assert.equal(await cdp.evaluate("document.querySelectorAll('#iq-table-body tr.iq-folded:not([hidden])').length"), 0, "the toggle must fold them back");
    // The home sidebar carries ten metrics now (SNR and injection safety added).
    assert.equal(await cdp.evaluate("document.querySelectorAll('#metrics .metric').length"), 10, "the sidebar must carry ten metrics");
    const metricLabels = await cdp.evaluate("[...document.querySelectorAll('#metrics .metric span')].map((n) => n.textContent)");
    assert.ok(metricLabels.includes("SNR"), "the SNR metric must be surfaced on the home sidebar");
    assert.ok(metricLabels.includes("注射安全"), "the injection-safety metric must be surfaced on the home sidebar");
    // The injection-safety panel renders its advisory figures.
    assert.ok((await cdp.evaluate("document.querySelectorAll('#safety .p2-figure').length")) >= 6, "the injection-safety panel must render its indicators");
    assert.match(await cdp.evaluate("document.getElementById('safety-heading').textContent"), /注射安全/);
    // The contrast catalog renders one row per agent with a provenance column.
    const catalogRows = await cdp.evaluate("document.querySelectorAll('#catalog-body tr').length");
    assert.equal(catalogRows, 16, `the contrast catalog must list every agent, saw ${catalogRows}`);
    assert.match(await cdp.evaluate("document.getElementById('catalog-heading').textContent"), /对比剂目录/);
    // The concentrations added this round are exposed as added, not left for a
    // reader to diff against the previous catalog by hand.
    const badges = await cdp.evaluate("document.querySelectorAll('#catalog-body .new-badge').length");
    assert.equal(badges, 8, `the eight added concentrations must carry the added badge, saw ${badges}`);
    // The CO/CBV helper no longer overflows: it uses a short source label and an integer volume.
    const coCbv = await cdp.evaluate("[...document.querySelectorAll('#metrics .metric em')].at(-1).textContent");
    assert.doesNotMatch(coCbv, /estimated_from_demographics/, "the raw CO-source slug must not be shown");
    assert.match(coCbv, /^\S+ \d+ mL$/, `CO/CBV helper must be short, saw: ${coCbv}`);

    // Evidence export: the detailed tables converge into one downloadable document.
    assert.match(await cdp.evaluate("document.getElementById('export-heading').textContent"), /证据包/);
    const bundleShape = await cdp.evaluate("(() => { const b = globalThis.__flowline.buildEvidence(); return b && { sections: b.sections.length, tables: b.tables.length, scenario: b.scenario, boundary: b.boundary.length }; })()");
    assert.ok(bundleShape, "the evidence bundle must build in the browser");
    assert.ok(bundleShape.sections >= 8, `evidence bundle must cover every panel, saw ${bundleShape.sections} sections`);
    assert.ok(bundleShape.tables >= 6, `evidence bundle must carry the detailed tables, saw ${bundleShape.tables} tables`);
    assert.equal(bundleShape.scenario, "ccta");
    assert.ok(bundleShape.boundary >= 4, "every panel boundary must travel with the evidence");
    const csvHead = await cdp.evaluate("globalThis.__flowline.renderEvidence(globalThis.__flowline.buildEvidence(), 'csv').split('\\n')[0]");
    assert.equal(csvHead, "section,item,value,unit,note");
    // Exercise the real HTTP server, user input, numerical rendering and CSV download.
    const beforeEdit = await cdp.evaluate("document.querySelector('.metric strong').textContent");
    const edited = await cdp.evaluate(`(() => {
      const slider = document.getElementById("contrast-volume");
      const original = slider.value;
      slider.value = String(Number(original) - 10);
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      return { original, displayed: document.getElementById("contrast-volume-out").textContent };
    })()`);
    assert.match(edited.displayed, new RegExp(String(Number(edited.original) - 10)));
    assert.notEqual(await cdp.evaluate("document.querySelector('.metric strong').textContent"), beforeEdit, "a changed dose must recalculate the visible output");
    const downloadDir = join(profile, "downloads");
    mkdirSync(downloadDir);
    await cdp.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloadDir });
    await cdp.evaluate("document.getElementById('export-csv').click()");
    let downloaded;
    for (let i = 0; i < 50 && !downloaded; i += 1) {
      downloaded = readdirSync(downloadDir).find(name => name.endsWith(".csv"));
      if (!downloaded) await sleep(100);
    }
    assert.ok(downloaded, "the browser must save an actual CSV file");
    const csv = readFileSync(join(downloadDir, downloaded), "utf8");
    assert.equal(csv.split("\n")[0].trim(), csvHead);
    const expected = await cdp.evaluate("globalThis.__flowline.renderEvidence(globalThis.__flowline.buildEvidence(), 'csv')");
    assert.equal(csv, expected, "downloaded contents must reflect the edited scenario");
    await cdp.evaluate(`(() => {
      const slider = document.getElementById("contrast-volume");
      slider.value = ${JSON.stringify(edited.original)};
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    // The detailed engineering tables are folded, not expanded, by default.
    const folds = await cdp.evaluate("[...document.querySelectorAll('details.detail-fold')].map((d) => d.open)");
    assert.ok(folds.length >= 5, `the detailed tables must be foldable, saw ${folds.length}`);
    assert.deepEqual([...new Set(folds)], [false], "the detailed tables must start folded");

    // P2 panel renders: regression table rows, mesh-quality figures, nozzle anchor.
    const p2Rows = await cdp.evaluate("document.querySelectorAll('#p2-regression-body tr').length");
    assert.ok(p2Rows >= 10, `P2 regression table must show >= 10 cases, saw ${p2Rows}`);
    assert.equal(await cdp.evaluate("document.getElementById('p2-heading').textContent"), "计算质量核查");
    assert.ok((await cdp.evaluate("document.querySelectorAll('#p2-nozzle .p2-figure').length")) >= 3, "P2 nozzle anchor must render");

    // P3 panel renders: surrogate gate figures, inverse case rows, field families.
    assert.equal(await cdp.evaluate("document.getElementById('p3-heading').textContent"), "协议搜索与 Test Bolus 校准");
    assert.ok((await cdp.evaluate("document.querySelectorAll('#p3-surrogate .p2-figure').length")) >= 3, "P3 surrogate figures must render");
    const p3Rows = await cdp.evaluate("document.querySelectorAll('#p3-inverse-body tr').length");
    assert.ok(p3Rows >= 6, `P3 inverse table must show >= 6 cases, saw ${p3Rows}`);
    assert.equal(await cdp.evaluate("document.querySelectorAll('#p3-field-body tr').length"), 4, "P3 field surrogate must show four families");
    assert.ok((await cdp.evaluate("document.querySelectorAll('#p3-acquisition-body tr').length")) >= 8, "P3 discrete OEM acquisition table must render");

    // Switch to English through the real toggle button.
    await cdp.evaluate("document.getElementById('locale-en').click()");
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(await cdp.evaluate("globalThis.__flowline.getLocale()"), "en");
    assert.equal(await cdp.evaluate("document.documentElement.lang"), "en");
    const enHeading = await cdp.evaluate("document.getElementById('curve-heading').textContent");
    const enStatus = await cdp.evaluate("document.querySelector('.status span:last-child').textContent");
    assert.equal(enHeading, "Enhancement over time");
    assert.match(enStatus, /research prototype/i);
    assert.match(enStatus, /not for clinical decision-making/i);
    assert.equal(await cdp.evaluate("document.querySelector('.brand span:nth-child(2)').textContent"), "Flow-Image");
    assert.equal(await cdp.evaluate("document.querySelector('.crumb[data-card=\"imaging\"] .crumb-label').textContent"), "Image quality and imaging conditions", "breadcrumb labels must localize");
    assert.equal(await cdp.evaluate("document.getElementById('locale-en').getAttribute('aria-pressed')"), "true");
    assert.equal(await cdp.evaluate("document.getElementById('locale-zh').getAttribute('aria-pressed')"), "false");
    assert.match(await cdp.evaluate("document.querySelector('.flow-banner-kicker').textContent"), /Non-Newtonian rheology field/);
    // Chart and metrics re-render in English without changing selection or numbers.
    assert.equal(await cdp.evaluate("document.getElementById('roi-label').textContent"), "CCTA");
    assert.equal(await cdp.evaluate("document.getElementById('agent').value"), zhAgent, "locale switch changed the selected agent");
    const enPeak = await cdp.evaluate("document.querySelector('.metric strong').textContent");
    assert.match(enPeak, /^[\d.]+ HU$/);
    assert.equal(enPeak.replace(" HU", ""), zhPeak.replace(" HU", ""), "locale switch changed the peak value");

    // P1 demo also re-renders in English, and its geometry select is localized.
    assert.equal(await cdp.evaluate("document.getElementById('p1-heading').textContent"), "One concentration curve four imaging conditions");
    const enStage = await cdp.evaluate("document.getElementById('p1-stage').textContent");
    assert.match(enStage, /0D only/, `expected English 0D stage, saw: ${enStage}`);
    assert.equal(await cdp.evaluate("document.querySelector('#p1-geometry option').textContent"), "0D only (aortic-root inlet)");
    assert.equal(await cdp.evaluate("document.querySelectorAll('#p1-table-body tr').length"), 4, "P1 table must survive the locale switch");
    assert.equal(await cdp.evaluate("document.getElementById('ct-type').value"), zhCtType, "locale switch changed CT type");
    assert.equal(await cdp.evaluate("document.getElementById('tube-voltage').value"), zhEnergyIndex, "locale switch changed energy-slider index");
    assert.equal(await cdp.evaluate("document.getElementById('tube-voltage-out').textContent"), zhEnergyOut, "locale switch changed selected energy");

    // P2 panel also re-renders in English.
    assert.equal(await cdp.evaluate("document.getElementById('p2-heading').textContent"), "Computational quality checks");
    assert.ok((await cdp.evaluate("document.querySelectorAll('#p2-regression-body tr').length")) >= 10, "P2 table must survive the locale switch");

    // P3 panel also re-renders in English.
    assert.equal(await cdp.evaluate("document.getElementById('p3-heading').textContent"), "Protocol search and Test Bolus calibration");
    assert.equal(await cdp.evaluate("document.querySelectorAll('#p3-field-body tr').length"), 4, "P3 field table must survive the locale switch");
    assert.equal(await cdp.evaluate("document.querySelector('#p3-field-body tr td').textContent"), "Straight", "P3 family label must be localized");
    assert.ok((await cdp.evaluate("document.querySelectorAll('#p3-acquisition-body tr').length")) >= 8, "P3 acquisition table must survive the locale switch");

    // Persisted to localStorage.
    assert.equal(await cdp.evaluate("localStorage.getItem('flowline.locale')"), "en");

    // Switch back to Chinese.
    await cdp.evaluate("document.getElementById('locale-zh').click()");
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(await cdp.evaluate("globalThis.__flowline.getLocale()"), "zh");
    assert.equal(await cdp.evaluate("document.getElementById('curve-heading').textContent"), zhHeading);
    assert.equal(await cdp.evaluate("document.querySelector('.status span:last-child').textContent"), zhStatus);
    assert.equal(await cdp.evaluate("localStorage.getItem('flowline.locale')"), "zh");

    // No user-visible element is left untranslated after the round trip.
    const emptyI18n = await cdp.evaluate("[...document.querySelectorAll('[data-i18n]')].filter((n) => !n.textContent.trim()).map((n) => n.dataset.i18n)");
    assert.deepEqual(emptyI18n, [], `untranslated nodes: ${emptyI18n.join(", ")}`);
  } catch (error) {
    if (chromeStderr.trim()) t.diagnostic(`Chrome stderr:\n${chromeStderr.trim()}`);
    throw error;
  } finally {
    cdp?.close();
    chrome.kill("SIGKILL");
    await waitForExit(chrome);
    server.close();
    await removeProfileDir(profile);
  }
});
