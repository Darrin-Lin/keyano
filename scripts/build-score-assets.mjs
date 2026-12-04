import { build } from "esbuild";
import {
  readFileSync,
  writeFileSync,
  readdirSync,
  copyFileSync,
  mkdirSync,
} from "node:fs";
mkdirSync("src/score", { recursive: true });
const options = {
  bundle: true,
  minify: true,
  write: false,
  format: "iife",
  platform: "browser",
  external: ["node:*"],
  target: "es2022",
  legalComments: "inline",
};
const zip = await build({
  ...options,
  stdin: {
    contents: "export {unzipSync, strFromU8} from 'fflate';",
    resolveDir: process.cwd(),
  },
  globalName: "KeylightZip",
});
writeFileSync("src/score/zip.js", zip.outputFiles[0].text);
const pdf = await build({
  ...options,
  stdin: {
    contents: "export * from 'pdfjs-dist/legacy/build/pdf.mjs';",
    resolveDir: process.cwd(),
  },
  globalName: "KeylightPDF",
});
const worker = await build({
  ...options,
  entryPoints: ["node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
});
const fonts = Object.fromEntries(
  readdirSync("node_modules/pdfjs-dist/standard_fonts")
    .filter((n) => /\.(pfb|ttf)$/.test(n))
    .map((n) => [
      n,
      readFileSync("node_modules/pdfjs-dist/standard_fonts/" + n).toString(
        "base64",
      ),
    ]),
);
writeFileSync(
  "src/score/pdf.js",
  pdf.outputFiles[0].text +
    "\nglobalThis.KeylightPDFWorker=" +
    JSON.stringify(worker.outputFiles[0].text) +
    ";\nglobalThis.KeylightPDFFonts=" +
    JSON.stringify(fonts) +
    ";",
);
copyFileSync("node_modules/pdfjs-dist/LICENSE", "src/score/PDF-LICENSE.txt");
copyFileSync("node_modules/fflate/LICENSE", "src/score/ZIP-LICENSE.txt");
for (const name of ["LICENSE_FOXIT", "LICENSE_LIBERATION"])
  copyFileSync(
    "node_modules/pdfjs-dist/standard_fonts/" + name,
    "src/score/" + name + ".txt",
  );
console.log("Built local PDF and MusicXML archive readers");
