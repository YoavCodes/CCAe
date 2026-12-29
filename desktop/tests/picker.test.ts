import { expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseColor } from "../src/picker";

test("picker reads six-digit RGB from native helper output", () => {
  expect(parseColor("#000000")).toBe("#000000");
  expect(parseColor("colorspace: sRGB\n#fA0bCc\r\n")).toBe("#FA0BCC");
  expect(parseColor("#ffffff\n")).toBe("#FFFFFF");
});

test("picker does not manufacture a color on cancellation or bad output", () => {
  for (const input of ["", "cancelled", "#12", "abc123", "#11223344", "#fffggg"]) {
    expect(parseColor(input)).toBeNull();
  }
});

test.skipIf(process.platform === "win32")("picker serializes requests and recovers from helper failures", async () => {
  // Exercise the packaged directory layout with a fake helper. Never open a display.
  const root = mkdtempSync(join(tmpdir(), "cca-picker-"));
  try {
    const folder = join(root, "bun");
    const script = join(folder, "picker.ts");
    const helper = join(root, "picker");
    mkdirSync(folder);
    copyFileSync(join(import.meta.dir, "../src/picker.ts"), script);
    const { pickColor } = await import(script);
    writeFileSync(helper, "#!/bin/sh\nexit 1\n", { mode: 0o700 });
    await expect(pickColor()).rejects.toThrow("Screen color selection failed");

    writeFileSync(helper, "#!/bin/sh\necho '#12aa45'\n");
    const first = pickColor();
    expect(await pickColor()).toBeNull();
    expect(await first).toBe("#12AA45");

    writeFileSync(helper, "#!/bin/sh\nexit 0\n");
    expect(await pickColor()).toBeNull();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
