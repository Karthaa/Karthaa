// Writes profile/preview.html: every card in light and dark at GitHub's README width.
import { writeFile, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(here, "config.json"), "utf8"));
const rows = [
  [["header", 100]], [["about", 100]], [["stack", 100]], [["stats", 49], ["languages", 49]], [["streak", 100]],
  [["projects", 100]], [["project-1", 49], ["project-2", 49]], [["project-3", 49], ["project-4", 49]],
  [["link-1", 23], ["link-2", 23], ["link-3", 23], ["link-4", 23]], [["footer", 100]],
];
const col = (mode, bg) => `<section style="background:${bg};padding:24px 0"><div style="width:830px;margin:0 auto;text-align:center">${rows
  .map((r) => `<p style="margin:0 0 14px">${r.map(([n, w]) => `<img src="cards/${n}-${mode}.svg" style="width:${w}%">`).join(" ")}</p>`)
  .join("")}</div></section>`;
await writeFile(join(here, "preview.html"), `<!doctype html><meta charset="utf-8"><title>${config.username} profile preview</title><body style="margin:0;font-family:sans-serif">
<div style="display:flex;flex-wrap:wrap">${col("dark", "#0d1117")}${col("light", "#ffffff")}</div></body>`);
console.log("Open profile/preview.html in a browser.");
