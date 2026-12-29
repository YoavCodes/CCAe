export type Panel = "main" | "deficiency" | "preferences" | "about";
export type Message = { channel: string; args: unknown[] };
export type DesktopRPC = {
  bun: {
    requests: { invoke: { params: Message; response: unknown } };
    messages: { action: Message };
  };
  webview: { requests: {}; messages: { event: Message } };
};

const channels = new Map([
  ["changeFromRGBComponent", ["red", "green", "blue", "alpha"]],
  ["changeFromHSLComponent", ["hue", "saturationl", "lightness", "alpha"]],
  ["changeFromHSVComponent", ["hue", "saturationv", "value", "alpha"]],
]);

export function isSection(value: unknown) {
  return value === "foreground" || value === "background";
}
export function isColorAction({ channel, args }: Message) {
  if (channel === "switchColors") return true;
  const [section, component, value] = args;
  if (!isSection(section)) return false;
  if (channel === "getColorFromPicker") return true;
  if (typeof component !== "string") return false;
  if (channel === "changeFromString") return component.length > 0 && component.length < 256;
  return channels.get(channel)?.includes(component) === true &&
    !(component === "alpha" && section === "background") &&
    (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
    Number.isFinite(Number(value));
}
export function editable(panel: Panel, key: string) {
  if (panel === "main") return /^(foreground|background)\.(format|sliders\.(open|tab))$/.test(key);
  if (panel !== "preferences") return false;
  return ["lang", "checkForUpdates", "colorScheme", "rounding", "picker",
    "foreground.picker.shortcut", "background.picker.shortcut",
    "copy.regularTemplate", "copy.shortTemplate"].includes(key);
}

// These are the original About links and the upstream release page.
export function externalLink(value: unknown) {
  if (typeof value !== "string") return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === "https:" && !url.username && !url.password && !url.port &&
    ["www.tpgi.com", "github.com", "raw.githubusercontent.com", "www.igormarques.ca"].includes(url.hostname);
}
