import { expect, test } from "bun:test";
import { editable, externalLink, isColorAction } from "../src/protocol";
import { shortcut } from "../src/menu";

test("restrict settings changes by window and key", () => {
  expect(editable("preferences", "lang")).toBe(true);
  expect(editable("main", "foreground.sliders.open")).toBe(true);
  expect(editable("main", "background.format")).toBe(true);
  for (const panel of ["main", "about", "deficiency", "preferences"] as const) {
    expect(editable(panel, "position.x")).toBe(false);
    expect(editable(panel, "localLang")).toBe(false);
    expect(editable(panel, "__proto__")).toBe(false);
  }
  expect(editable("main", "copy.shortTemplate")).toBe(false);
  expect(editable("deficiency", "lang")).toBe(false);
});

test("allow only section-specific controls with finite values", () => {
  const rgb = (...args: unknown[]) => isColorAction({ channel: "changeFromRGBComponent", args });
  expect(rgb("foreground", "red", "123", true)).toBe(true);
  expect(rgb("foreground", "alpha", 0)).toBe(true);
  expect(rgb("background", "alpha", "0.5")).toBe(false);
  expect(rgb("foreground", "lightness", 23)).toBe(false);
  expect(rgb("background", "blue", "")).toBe(false);
  expect(rgb("foreground", "red", "Infinity")).toBe(false);
  expect(rgb("other", "red", "10")).toBe(false);
  expect(isColorAction({ channel: "getColorFromPicker", args: ["foreground"] })).toBe(true);
  expect(isColorAction({ channel: "colorFromPicker", args: ["foreground", "#000"] })).toBe(false);
});

test("accept upstream About links and reject arbitrary navigation", () => {
  expect(externalLink("https://www.tpgi.com/color-contrast-checker/")).toBe(true);
  expect(externalLink("https://github.com/ThePacielloGroup/CCAe")).toBe(true);
  for (const u of ["file:///tmp", "http://github.com", "https://github.com.invalid",
    "https://github.com:9001", "javascript:alert(0)", "https://a@github.com/", null]) {
    expect(externalLink(u)).toBe(false);
  }
});

test("keep copy, simulation and zoom shortcuts without intercepting plain typing", () => {
  const action = (key: string, modified = true) => shortcut({ key, ctrlKey: modified, metaKey: modified } as KeyboardEvent);
  expect(action("f")).toBe("regular");
  expect(action("s")).toBe("short");
  expect(action("s", false)).toBeUndefined();
  expect(action("b")).toBe("deficiency");
  expect(action("=")).toBe("in");
  expect(action("-")).toBe("out");
  expect(action("0")).toBe("actual");
});
