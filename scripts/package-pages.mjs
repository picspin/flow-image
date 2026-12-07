import { cp, lstat, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";

const root = new URL("../", import.meta.url);
const destination = process.argv[2]
  ? resolve(process.argv[2])
  : await mkdtemp(join(tmpdir(), "flow-image-pages-"));
if (process.argv[2]) await mkdir(destination); // refuse an existing dir; never package stale files

const trees = ["web", "shared"];
for (const tree of trees) {
  const to = tree === "web" ? destination : join(destination, tree);
  await cp(new URL(tree + "/", root), to, {
    recursive: true,
    filter: async (path) => {
      const info = await lstat(path);
      if (info.isSymbolicLink()) throw new Error(`Unexpected symbolic link: ${path}`);
      return info.isDirectory() || /\.(?:html|m?js|css|json|csv|table|woff2)$/i.test(path);
    }
  });
}
// Local serving mounts web/ at root with shared/ alongside. In a Pages project
// URL the extra ".." would escape /flow-image/, so rebase these two entry modules.
for (const entry of ["app.mjs", "flow-banner.mjs"]) {
  const file = join(destination, entry);
  const source = await readFile(file, "utf8");
  const rebased = source.replaceAll('"../shared/', '"./shared/');
  if (rebased === source) throw new Error(`Expected shared imports in ${entry}`);
  await writeFile(file, rebased);
}
await writeFile(join(destination, ".nojekyll"), "");
console.log(destination);
