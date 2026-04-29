import { access, readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const distDir = new URL("../dist/", import.meta.url);
const distPath = fileURLToPath(distDir);
const indexPath = join(distPath, "index.html");
const assetsPath = join(distPath, "assets");

await access(indexPath);
await access(assetsPath);

const html = await readFile(indexPath, "utf8");

if (!html.includes('<div id="root"></div>')) {
  throw new Error("Desktop smoke check failed: index.html is missing the root mount node.");
}

const assetEntries = await readdir(assetsPath);
const hasJavaScriptBundle = assetEntries.some((entry) => entry.endsWith(".js"));
const hasStylesheet = assetEntries.some((entry) => entry.endsWith(".css"));

if (!hasJavaScriptBundle || !hasStylesheet) {
  throw new Error("Desktop smoke check failed: built asset bundle is incomplete.");
}

console.log("desktop-smoke-ok");
