import { BrowserView, BrowserWindow, Screen, Utils } from "electrobun/main";
import { version } from "../../package.json";
import CCAController from "../../src/CCAcontroller.js";
import { checkForUpdates } from "../../src/update.js";
import { createI18n } from "./language";
import { pickColor } from "./picker";
import { Settings } from "./settings";
import { editable, externalLink, isColorAction, isSection, type DesktopRPC, type Message, type Panel } from "./protocol";

type View = {
  win: BrowserWindow;
  emit: (channel: string, ...args: unknown[]) => void;
  ready: boolean;
  zoom: number;
  height: number;
};
const windows = new Map<Panel, View>();
const store = new Settings(Utils.paths.userData);
const locale = () => createI18n(store.get("lang"), store.get("localLang"));
const labels = { main: "Main", deficiency: "Deficiency", about: "About", preferences: "Preferences" };
const sizes = {
  main: [480, 632], preferences: [500, 800], about: [350, 500], deficiency: [480, 420],
} as const;

function broadcast(channel: string, ...args: unknown[]) {
  for (const view of windows.values()) if (view.ready) view.emit(channel, ...args);
}
function report(e: unknown) {
  console.error(e);
  Utils.showMessageBox({ type: "error", title: "CCA", message: e instanceof Error ? e.message : String(e) });
}

// The shared controller registers just the commands and queries it supports.
type Handler = (event: null, ...args: unknown[]) => unknown;
const events = new Map<string, Handler>();
const queries = new Map<string, Handler>();
const controller = new CCAController(broadcast, store, {
  ipcMain: {
    on: (key: string, handler: Handler) => events.set(key, handler),
    handle: (key: string, handler: Handler) => queries.set(key, handler),
  },
  clipboard: { writeText: (text: string) => Utils.clipboardWriteText(text) },
  createI18n,
  forceNativePicker: true,
  async getColorFromPickerAddOn() {
    try { return await pickColor(); }
    catch (error) { report(error); return null; }
    finally { windows.get("main")?.win.activate(); }
  },
});

function areaAt(x: number, y: number) {
  return Screen.getAllDisplays().find(({ bounds: b }) =>
    x >= b.x && x + 60 < b.x + b.width && y >= b.y && y + 30 < b.y + b.height)?.workArea;
}
function frame(panel: Panel) {
  const x = store.get("position.x"), y = store.get("position.y");
  const saved = panel === "main" && x !== undefined && y !== undefined && areaAt(x, y);
  const parent = windows.get("main")?.win.getFrame();
  const area = saved || (parent && areaAt(parent.x, parent.y)) || Screen.getPrimaryDisplay().workArea;
  const width = Math.min(area.width, sizes[panel][0]), height = Math.min(area.height, sizes[panel][1]);
  return { width, height,
    x: saved ? x! : area.x + Math.round((area.width - width) / 2),
    y: saved ? y! : area.y + Math.round((area.height - height) / 2) };
}
function resize(panel: Panel, view: View) {
  const { x, y } = view.win.getFrame();
  const area = areaAt(x, y) || Screen.getPrimaryDisplay().workArea;
  const scale = 1.2 ** view.zoom;
  view.win.setSize(Math.min(area.width, Math.ceil(sizes[panel][0] * scale)),
    Math.min(area.height, Math.ceil(view.height * scale)));
}

function open(panel: Panel) {
  const current = windows.get(panel);
  if (current) {
    current.win.unminimize();
    current.win.show();
    current.win.activate();
    return;
  }
  const rpc = BrowserView.defineRPC<DesktopRPC>({ handlers: {
    requests: { invoke: async message => {
      try { return await invoke(panel, message); }
      catch (error) { report(error); throw error; }
    } },
    messages: { action: message => { action(panel, message).catch(report); } }
  } });
  const url = "views://ui/" + panel + ".html";
  const win = new BrowserWindow({ title: locale().T(labels[panel], "Title"), url,
    frame: frame(panel), navigationRules: JSON.stringify(["^*", url]), rpc });
  windows.set(panel, { win, ready: false, zoom: 0, height: sizes[panel][1],
    emit: (channel, ...args) => rpc.send.event({ channel, args }) });
  if (panel === "main") {
    win.setAlwaysOnTop(store.get("alwaysOnTop"));
    let pending: ReturnType<typeof setTimeout> | undefined;
    let last: { x: number; y: number } | undefined;
    const flush = () => {
      clearTimeout(pending);
      if (!last) return;
      const { x, y } = last;
      last = undefined;
      try { store.set("position.x", x); store.set("position.y", y); }
      catch (error) { report(error); }
    };
    win.on("move", () => {
      const { x, y } = win.getFrame();
      if (!areaAt(x, y)) return;
      last = { x, y };
      clearTimeout(pending);
      pending = setTimeout(flush, 250);
    });
    win.on("close", flush);
  }
  win.on("close", () => {
    windows.delete(panel);
    if (panel === "main") Utils.quit();
  });
}

// The original check is informational. Identify the upstream Electron build
// explicitly and link to its release page, never an installer for another runtime.
async function updates() {
  if (!store.get("allowUpdates") || !store.get("checkForUpdates")) return;
  const update = await checkForUpdates();
  if (!store.get("checkForUpdates") || !update || !externalLink(update.info)) return;
  const info = new URL(update.info);
  if (info.origin !== "https://github.com" || !/^\/ThePacielloGroup\/CCAe\/releases\/tag\/[\w.+-]+$/.test(info.pathname)) return;
  broadcast("newVersion", { version: update.version + " (Electron)", info: info.href });
}

async function changed(key: string, value: unknown) {
  switch (key) {
    case "rounding": return controller.updateContrastRatio();
    case "lang":
      for (const [panel, view] of windows) view.win.setTitle(locale().T(labels[panel], "Title"));
      broadcast("langChanged", value, store.get("localLang"));
      return controller.updateLanguage();
    case "checkForUpdates":
      if (value) updates().catch(console.warn);
      else broadcast("newVersion", false);
      break;
    case "colorScheme": return broadcast("colorSchemeChanged", value);
    case "foreground.format": return controller.updateColor("foreground");
    case "background.format": return controller.updateColor("background");
    case "foreground.picker.shortcut":
    case "background.picker.shortcut": return broadcast("configChanged", key, value);
  }
}

async function invoke(panel: Panel, { channel, args }: Message) {
  const [method, key, value] = args;
  if (channel === "store" && typeof key === "string") {
    if (method === "get") return store.get(key);
    if (method === "set" && editable(panel, key)) {
      if (store.set(key, value)) await changed(key, value);
      return true;
    }
  }
  if ((panel === "main" || panel === "deficiency") &&
      (channel === "getContrastRatioObject" || (channel === "getColorObject" && isSection(method)))) {
    return queries.get(channel)?.(null, ...args);
  }
  throw Error("Unsupported CCA request");
}

async function command(panel: Panel, view: View, id: unknown) {
  switch (id) {
    case "preferences": case "about": case "deficiency": return open(id);
    case "regular": return controller.copyRegularResults();
    case "short": return controller.copyShortResults();
    case "quit": return Utils.quit();
    case "pin": {
      const pinned = !store.get("alwaysOnTop");
      store.set("alwaysOnTop", pinned);
      windows.get("main")?.win.setAlwaysOnTop(pinned);
      return broadcast("pinned", pinned);
    }
    case "actual": case "in": case "out":
      view.zoom = id === "actual" ? 0 : Math.max(-3, Math.min(6, view.zoom + (id === "in" ? 0.5 : -0.5)));
      view.win.webview.setPageZoom(1.2 ** view.zoom);
      return resize(panel, view);
    case "previous": case "next": {
      const displays = Screen.getAllDisplays();
      if (!displays.length) return;
      const { x, y, width, height } = view.win.getFrame();
      const i = displays.findIndex(({ bounds: b }) =>
        x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height);
      const area = displays[(i + displays.length + (id === "next" ? 1 : -1)) % displays.length]!.workArea;
      view.win.setPosition(area.x + Math.round((area.width - width) / 2),
        area.y + Math.round((area.height - height) / 2));
    }
  }
}

async function action(panel: Panel, message: Message) {
  const view = windows.get(panel);
  if (!view) return;
  const { channel, args } = message;
  if (channel === (panel === "main" ? "init-app" : "init-" + panel)) {
    view.ready = true;
    view.emit("init", { version, lang: store.get("lang"), localLang: store.get("localLang"),
      pinned: store.get("alwaysOnTop") });
    if (panel === "main") {
      events.get("init-app")!(null);
      updates().catch(console.warn);
    }
    return;
  }
  if (!view.ready) return;
  if (channel === "command") return command(panel, view, args[0]);
  if (channel === "close") return view.win.close();
  if (channel === "external" && externalLink(args[0])) return Utils.openExternal(String(args[0]));
  if (panel !== "main") return;
  if (channel === "height-changed" && typeof args[0] === "number" && Number.isFinite(args[0])) {
    const height = Math.max(250, args[0]);
    if (height === view.height) return;
    view.height = height;
    return resize(panel, view);
  }
  if (isColorAction(message)) return events.get(channel)?.(null, ...args);
}

await controller.ready;
open("main");
