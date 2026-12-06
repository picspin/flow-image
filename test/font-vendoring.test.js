import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// The web app must render with its declared typefaces when offline. These
// sentinels make the local font contract explicit: no runtime Google request,
// the exact DM Sans / IBM Plex Mono weights used by the tokens, and actual
// WOFF2 assets at the paths CSS declares.
const root = fileURLToPath(new URL("..", import.meta.url));
const stylesPath = `${root}/web/styles.css`;
const APP_SOURCE_FILES = [
  "web/index.html", "web/styles.css", "web/app.mjs", "web/flow-banner.mjs"
];
async function styles() { return readFile(stylesPath, "utf8"); }

function declaredFontFiles(css) {
  return [...new Set([...css.matchAll(/vendor\/fonts\/([^"')]+\.woff2)/g)].map((match) => match[1]))];
}

test("font vendor: the Flow-Image application path has no Google Fonts runtime dependency", async () => {
  const css = await styles();
  assert.doesNotMatch(css, /^\s*@import/m, "the app stylesheet must not import a remote font stylesheet");
  for (const file of APP_SOURCE_FILES) {
    const source = await readFile(`${root}/${file}`, "utf8");
    assert.doesNotMatch(source, /fonts\.googleapis\.com|fonts\.gstatic\.com/i, `${file} must not request Google Fonts`);
  }
});

test("font vendor: local faces preserve the declared families and exact UI weights", async () => {
  const css = await styles();
  for (const weight of [400, 500, 600, 700]) {
    assert.match(css, new RegExp(`font-family:\\s*["']DM Sans["'][^}]*font-weight:\\s*${weight}`, "s"), `DM Sans ${weight} must be declared locally`);
  }
  for (const weight of [400, 500]) {
    assert.match(css, new RegExp(`font-family:\\s*["']IBM Plex Mono["'][^}]*font-weight:\\s*${weight}`, "s"), `IBM Plex Mono ${weight} must be declared locally`);
  }
  assert.match(css, /--sans:\s*"DM Sans",\s*"PingFang SC",\s*"Microsoft YaHei",\s*sans-serif/);
  assert.match(css, /--mono:\s*"IBM Plex Mono",\s*"SFMono-Regular",\s*Consolas,\s*monospace/);
});

test("font vendor: every declared local face is a checked-in WOFF2 asset", async () => {
  const css = await styles();
  const files = declaredFontFiles(css);
  // This is the complete Unicode-subset response for the exact formerly
  // imported Google Fonts request: 2 DM Sans subsets plus 6 subsets at each
  // IBM Plex Mono weight.
  assert.equal(files.length, 14, "every exact font subset must be vendored");
  for (const name of files) {
    const path = `${root}/web/vendor/fonts/${name}`;
    const [info, bytes] = await Promise.all([stat(path), readFile(path)]);
    assert.ok(info.size > 1_000, `${name} must not be a placeholder`);
    assert.equal(bytes.subarray(0, 4).toString("ascii"), "wOF2", `${name} must be a WOFF2 asset`);
  }
});
