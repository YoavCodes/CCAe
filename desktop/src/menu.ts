import { Language } from "./language";

const groups = [
  ["Colour Contrast Analyser (CCA)", [
    ["About CCA", "about", "F1"], ["Preferences", "preferences", "Ctrl+,"], ["Quit CCA", "quit", "Ctrl+Q"],
  ]],
  ["Edit", [
    ["Copy results", "regular", "Ctrl+F"], ["Copy short results", "short", "Ctrl+S"],
  ]],
  ["View", [
    ["Colour blindness simulation", "deficiency", "Ctrl+B"], ["Always on Top", "pin", ""],
    ["Actual Size", "actual", "Ctrl+0"], ["Zoom In", "in", "Ctrl++"], ["Zoom Out", "out", "Ctrl+-"],
    ["Move to previous monitor", "previous", "Ctrl+Alt+←"], ["Move to next monitor", "next", "Ctrl+Alt+→"],
  ]],
] as const;

const mac = process.platform === "darwin";

export function menu(language: Language, pinned: boolean, command: (action: string) => void) {
  const bar = document.getElementById("cca-menu") ?? document.createElement("nav");
  bar.id = "cca-menu";
  bar.replaceChildren();
  const t = (name: string) => language.T("Menu", name);
  let active: HTMLButtonElement | null = null;
  function dismiss() {
    if (!active) return;
    active.setAttribute("aria-expanded", "false");
    (active.nextElementSibling as HTMLElement).hidden = true;
    active = null;
  }
  for (const [name, actions] of groups) {
    const toggle = document.createElement("button");
    toggle.textContent = t(name);
    toggle.setAttribute("aria-expanded", "false");
    const list = document.createElement("div");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", t(name));
    list.hidden = true;
    toggle.onclick = () => {
      const show = active !== toggle;
      dismiss();
      if (show) {
        active = toggle;
        toggle.setAttribute("aria-expanded", "true");
        list.hidden = false;
        list.style.left = Math.max(0, Math.min(toggle.offsetLeft, bar.clientWidth - list.offsetWidth)) + "px";
        list.querySelector("button")?.focus();
      }
    };
    for (const [label, id, shortcut] of actions) {
      const item = document.createElement("button");
      item.textContent = t(label);
      if (id === "pin") item.setAttribute("aria-pressed", String(pinned));
      const hint = document.createElement("kbd");
      hint.textContent = mac ? shortcut.replace("Ctrl+", "⌘") : shortcut;
      item.append(hint);
      item.onclick = () => { dismiss(); toggle.focus(); command(id); };
      list.append(item);
    }
    bar.append(toggle, list);
  }
  bar.onfocusout = event => {
    if (!bar.contains(event.relatedTarget as Node)) dismiss();
  };
  bar.onkeydown = event => {
    if (event.key === "Escape") { active?.focus(); dismiss(); }
    if (active && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const buttons = [...active.nextElementSibling!.querySelectorAll("button")];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    }
  };
  if (!bar.isConnected) document.body.prepend(bar);
}

export function shortcut(event: KeyboardEvent) {
  if (event.key === "F1") return "about";
  if (!(mac ? event.metaKey : event.ctrlKey)) return;
  const key = event.key.toLowerCase();
  if (event.altKey || event.shiftKey) {
    if (key === "c") return event.altKey ? "short" : "regular";
    if (event.altKey && key === "arrowleft") return "previous";
    if (event.altKey && key === "arrowright") return "next";
  }
  return new Map(Object.entries({ ",": "preferences", b: "deficiency", f: "regular", s: "short",
    q: "quit", "0": "actual", "=": "in", "+": "in", "-": "out" })).get(key);
}
