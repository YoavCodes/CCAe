import { join } from "node:path";

// CCA's macOS and Windows helpers may print diagnostics alongside the color.
export function parseColor(output: string): string | null {
  return output.match(/#[0-9a-f]{6}(?![0-9a-f])/i)?.[0].toUpperCase() ?? null;
}

let active = false;

// One selection per user action. No shell or IPC-controlled executable path.
export async function pickColor(): Promise<string | null> {
  if (active) return null;
  active = true;
  try {
    const name = process.platform === "win32" ? "picker.exe" : "picker";
    const child = Bun.spawn([join(import.meta.dir, "..", name)], {
      stdin: "pipe", stdout: "pipe", stderr: "inherit", env: { ...process.env },
    });
    try {
      const output = await new Response(child.stdout).text();
      if (await child.exited !== 0) {
        throw new Error("Screen color selection failed. Check screen permissions and the desktop's picker support.");
      }
      return parseColor(output);
    } finally {
      // A closed parent pipe cancels both Linux backends, even on app exit.
      child.stdin.end();
      await child.exited;
    }
  } finally {
    active = false;
  }
}
