import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

process.chdir(import.meta.dir);
rmSync("out", { recursive: true, force: true });
mkdirSync("out/ui", { recursive: true });
await import("./build-picker");

const pages = ["main", "about", "preferences", "deficiency"];
const source = "../src/views";
for (const asset of ["icons", "css", "js/tabs.js"]) {
  cpSync(source + "/" + asset, "out/ui/" + asset, { recursive: true });
}
cpSync("src/menu.css", "out/ui/css/menu.css");
cpSync("../node_modules/focus-visible/dist/focus-visible.min.js", "out/ui/js/focus.js");
mkdirSync("out/entries");
for (const name of pages) {
  // Import the CommonJS renderer for its startup effects in the browser IIFE.
  writeFileSync("out/entries/" + name + ".ts", 'import "../../../src/views/js/' + name + '.js";');
  const html = readFileSync(source + "/" + name + ".html", "utf8");
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\' views:; style-src \'self\' views: \'unsafe-inline\'; img-src \'self\' views: data:">';
  const scripts = '<script src="js/' + name + '.js"></script>' +
    (name === "main" ? '<script src="js/focus.js"></script>' : "");
  const staged = html.replace("<head>", "<head>\n" + policy)
    .replace("</head>", '<link rel="stylesheet" href="css/menu.css"></head>')
    .replace(/<script>[^]*?<\/script>/, scripts);
  if (!staged.includes(scripts) || staged.includes("require(")) throw Error("Check " + name + " scripts");
  writeFileSync("out/ui/" + name + ".html", staged);
}

// Keep the original renderer entrypoints and store interface. Only the two
// Node-only imports are replaced in the browser build.
const build = await Bun.build({
  entrypoints: pages.map(name => "out/entries/" + name + ".ts"),
  target: "browser", format: "iife", outdir: "out/ui/js", minify: true,
  define: { "process.platform": JSON.stringify(process.platform), "process.env.OSTYPE": '""' },
  plugins: [{
    name: "cca-webview",
    setup(builder) {
      builder.onResolve({ filter: /^electron$/ }, () => ({ path: resolve("src/bridge.ts") }));
      builder.onResolve({ filter: /^\.\.\/\.\.\/i18n$/ }, () => ({ path: resolve("src/i18n.cjs") }));
    }
  }],
});
if (!build.success) throw new AggregateError(build.logs);
