import { Electroview } from "../.hutch/devkit/api/browser/index.ts";
import { Language } from "./language";
import { menu, shortcut } from "./menu";
import type { DesktopRPC, Message } from "./protocol";

const main = location.pathname.endsWith("/main.html");
const handlers = new Map<string, Set<Function>>();
let language: Language;
let pinned = false;
function command(action: string) { send("command", action); }

function receive({ channel, args }: Message) {
  if (channel === "init") {
    const config = args[0] as { lang: string; localLang: string; pinned: boolean };
    language = new Language(config.lang, config.localLang);
    pinned = config.pinned;
  }
  if (channel === "langChanged") language = new Language(String(args[0]), String(args[1]));
  if (channel === "pinned") pinned = args[0] === true;
  if (main && ["init", "langChanged", "pinned"].includes(channel)) menu(language, pinned, command);
  if (!main && channel === "colorSchemeChanged") {
    document.documentElement.classList.remove("force-light", "force-dark", "system");
    document.documentElement.classList.add(String(args[0]));
  }
  for (const callback of handlers.get(channel) || []) callback({}, ...args);
}

const rpc = Electroview.defineRPC<DesktopRPC>({
  handlers: { requests: {}, messages: { event: receive } }
});
new Electroview({ rpc });
function send(channel: string, ...args: unknown[]) {
  if (channel === "height-changed") {
    const mainElement = document.querySelector("main");
    if (!mainElement) return;
    args = [mainElement.offsetHeight + (document.getElementById("cca-menu")?.offsetHeight || 0)];
  }
  rpc.send.action({ channel, args });
}
// Defer Preferences close until all its asynchronous store writes have finished.
const pending = new Set<Promise<unknown>>();
function invoke(channel: string, ...args: unknown[]) {
  const result = rpc.request.invoke({ channel, args });
  if (channel === "store" && args[0] === "set") {
    pending.add(result);
    result.then(() => pending.delete(result), () => pending.delete(result));
  }
  return result;
}
export const ipcRenderer = {
  send, invoke,
  on(channel: string, listener: Function) {
    if (!handlers.has(channel)) handlers.set(channel, new Set());
    handlers.get(channel)!.add(listener);
  }
};
export const shell = { openExternal(url: string) { send("external", url); } };
window.close = () => { Promise.all(pending).then(() => send("close")).catch(console.error); };
document.addEventListener("keydown", event => {
  // CCA announces both copy aliases in the body key handler. Honor those
  // aliases but yield other handled keys to the configurable eyedroppers.
  if (event.defaultPrevented && event.code !== "KeyC") return;
  if (!main && event.key === "Escape") return window.close();
  const action = shortcut(event);
  if (!action) return;
  event.preventDefault();
  command(action);
});
if (main) {
  new ResizeObserver(() => send("height-changed")).observe(document.querySelector("main")!);
}
