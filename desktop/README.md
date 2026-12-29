# Colour Contrast Analyser on Electrobun

The alternative desktop target uses Bun, the system WebView and Electrobun 2.0.8. The two targets share the colour engine, WCAG decisions, settings defaults, four HTML views, translations and renderer scripts. The original Electron entry point remains available.

## Build locally

Install Bun 1.3, Node.js, npm and the native dependencies for Electrobun on your platform. Linux needs WebKitGTK, a C compiler, pkg-config, Xlib and GLib/GIO development headers. Run these commands from the repository root.

```sh
npx --yes yarn@1.22.22 install --frozen-lockfile --production --ignore-scripts --non-interactive
npm test
cd desktop
bun install --frozen-lockfile --ignore-scripts
bun run dev
```

The production install supplies the original JavaScript libraries without Electron or its build tools. If you also work on the Electron target, use its normal full installation instead. The desktop directory has a separate lockfile. After a change to the original views, restart the dev command to restage them.

From this directory, run `bun run pack` to produce a local stable build and archives in `desktop-build` and `artifacts`. The build has no publishing step. The Electron packager excludes this directory.

## What changes

- The shared controller receives its event bus, picker, clipboard and translation loader from the host. The WebView build maps the two Node-specific renderer imports to browser modules and serves only bundled views. The Bun host validates event arguments and restricts preference writes by window.
- The application, Edit and View menus are in the WebView. Ctrl+F and Ctrl+S copy long and short results. Ctrl+B opens colour blindness simulation, Ctrl+comma opens Preferences, F1 opens About and Ctrl+Q exits. Use Command in place of Ctrl on macOS. Ctrl+Tab swaps colours. The system WebView handles text editing.
- Preferences live in a separate Electrobun profile. Defaults follow the original settings schema. Invalid settings are backed up on first save. If another process changes the file, reopen CCA before editing. Existing Electron settings are untouched.
- F11 and F12 select the foreground and background. The host uses the platform picker directly, so the Electron picker selector is hidden. On X11 a colour ring follows the pointer until selection or cancellation. Left-click to select, or cancel with Escape or a right-click. On Wayland the desktop must support the PickColor portal. macOS and Windows builds reuse the existing native helpers. The macOS helper is Intel-only and requires Rosetta on Apple Silicon.
- The optional update check still reports upstream Electron releases. It links to the release page and does not install updates.

## Verification

`npm test` from the repository root runs the Bun tests. They cover threshold rounding, alpha compositing, colour formats and linked sliders, eight simulations, translations and clipboard templates, storage validation and recovery, picker cancellation and the host message boundary. On Linux after staging, run `python3 tests/portal.py` from this directory for the private D-Bus tests. These require python3-gi, python3-dbus and dbus-daemon.

For a manual check, enter #777777 on white. The raw contrast is 4.478 to 1. Large text passes AA and regular text fails. Check both clipboard formats, switch colours, expand the sliders and open simulation. Try a known pixel and cancellation. Save a language, precision and theme change, then restart and verify all three settings.

The packaged target was exercised on Linux ARM64 with X11. The portal tests use a simulated service. Live Wayland, Windows, macOS, multiple monitors, screen readers, signing and online release checks still need platform testing.
