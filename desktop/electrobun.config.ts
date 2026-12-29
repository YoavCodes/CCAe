import { version } from "../package.json";

const picker = process.platform === "win32" ? "picker.exe" : "picker";
export default {
  app: { name: "CCA", identifier: "com.tpgi.cca.webview", version },
  runtime: { rpcTransport: "native" },
  release: { updateAuthority: "none" },
  build: {
    buildFolder: "desktop-build",
    mainProcess: "bun",
    bun: { entrypoint: "src/main.ts" },
    copy: { "out/ui": "views/ui", ["out/" + picker]: picker },
    linux: { bundleCEF: false, icon: "../build/icon.png" },
    mac: { bundleCEF: false, icons: "../build/MacOSIconP3.iconset" },
    win: { bundleCEF: false, icon: "../build/icon.ico" },
  },
};
