// Baut die Anwendung zu einer einzigen HTML-Datei (dist/index.html) für die Veröffentlichung als Artefakt.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const ergebnis = await build({
  entryPoints: ["app/src/main.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  minify: true,
  write: false,
  legalComments: "none",
});
const js = ergebnis.outputFiles[0].text.replace(/<\/(script)/gi, "<\\/$1");
const css = await readFile("app/styles.css", "utf8");
const vorlage = await readFile("app/index.html", "utf8");
const html = vorlage
  .replace("/*__CSS__*/", () => css)
  .replace("/*__JS__*/", () => js);
await mkdir("dist", { recursive: true });
await writeFile("dist/index.html", html);
console.log(`dist/index.html geschrieben (${(html.length / 1024).toFixed(1)} KiB)`);
