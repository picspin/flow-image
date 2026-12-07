import { createServer } from "node:http";
import { existsSync, createReadStream } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

const root = join(import.meta.dirname, "..");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".woff2": "font/woff2", ".csv": "text/csv; charset=utf-8" };

export function createSandboxServer({ pagesDir } = {}) {
  const contentRoot = pagesDir ? resolve(pagesDir) : root;
  return createServer((req, res) => {
    const pathname = new URL(req.url, `http://${req.headers.host}`).pathname;
    // The root document is served from web/, so root-relative CSS/JS requests
    // also resolve under web/. Shared calculation code stays deliberately public
    // at /shared/ for the local prototype and Mini Program adapter.
    const projectPrefix = "/flow-image/";
    const requestPath = pagesDir
      ? (pathname.startsWith(projectPrefix) ? pathname.slice(projectPrefix.length) || "index.html" : null)
      : (pathname === "/" ? "/web/index.html" : (pathname.startsWith("/shared/") ? pathname : `/web${pathname}`));
    const filePath = requestPath === null ? "" : normalize(join(contentRoot, requestPath));
    if (!filePath.startsWith(contentRoot + "/") || !existsSync(filePath)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Not found"); return;
    }
    res.writeHead(200, { "Content-Type": types[extname(filePath)] || "application/octet-stream", "Cache-Control": "no-store" });
    createReadStream(filePath).pipe(res);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const port = Number(process.env.PORT || 4173);
  const server = createSandboxServer();
  server.listen(port, "127.0.0.1", () => console.log(`Hemodynamics sandbox: http://127.0.0.1:${server.address().port}`));
}
