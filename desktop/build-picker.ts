// Stage the platform-specific executable next to the app's bun/ directory.
import { chmodSync, copyFileSync, mkdirSync } from "node:fs";

mkdirSync("out", { recursive: true });
if (process.platform === "linux") {
  const flags = Bun.spawnSync(["pkg-config", "--cflags", "--libs", "x11", "gio-2.0"]);
  if (!flags.success) {
    throw new Error("Install the X11 and GLib development packages. " + flags.stderr.toString());
  }
  const compiled = Bun.spawnSync([
    process.env.CC || "cc", "-O2", "-Wall", "-Wextra",
    "src/picker.c", "src/portal.c", "-o", "out/picker",
    ...flags.stdout.toString().trim().split(/\s+/),
  ], { stderr: "inherit" });
  if (!compiled.success) throw new Error("Failed to compile the screen color picker");
} else if (process.platform === "darwin") {
  copyFileSync("../src/picker/darwin/ColorPicker", "out/picker");
  chmodSync("out/picker", 0o755);
} else if (process.platform === "win32") {
  copyFileSync("../src/picker/win32/ColorPicker32.exe", "out/picker.exe");
} else {
  throw new Error("Unsupported picker platform: " + process.platform);
}
