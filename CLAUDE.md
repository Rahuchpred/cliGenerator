# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Run Commands

- **Build:** `npm run build` (runs `tsc`, outputs to `dist/`)
- **Run CLI directly:** `npm start -- <image> [options]` (uses `tsx`)
- **Dev mode (watch):** `npm run dev`
- **Web server (SVG bar art UI):** `npm run web` (starts HTTP server on port 3000)

No test framework is configured.

## Architecture

This is a TypeScript ESM project (`"type": "module"`) with two output modes:

### CLI Tool (`cligen`)
Converts images to animated ASCII art in the terminal.

Pipeline: **image file** → `converter.ts` (sharp resize + pixel sampling → `AsciiGrid`) → `renderer.ts` (chalk ANSI coloring → string) → stdout. Optional animation loop in `animator.ts` renders frames via ANSI escape codes.

- `src/index.ts` — CLI entry point (commander). Parses options, orchestrates convert → render/animate.
- `src/converter.ts` — `imageToAsciiGrid()`: sharp resize, luminance-based character mapping, produces `AsciiGrid` (2D array of `AsciiCell`).
- `src/renderer.ts` — `renderGrid()`: converts grid to ANSI-colored string via chalk. Supports color/grayscale/none modes and block character mode.
- `src/animator.ts` — `startAnimation()`: runs a setInterval loop applying an effect function each frame, re-rendering with ANSI cursor repositioning.
- `src/effects/` — Each file exports an `EffectFn` (`(grid, t, intensity) => grid`). Effects: `color-cycle`, `wave`, `pulse`, `matrix`. All deep-clone the grid before mutating.
- `src/types.ts` — Core types: `AsciiCell` (char + rgb + brightness), `AsciiGrid`, `RenderOptions`, `CliOptions`, `EffectFn`.
- `src/utils.ts` — Color conversion (RGB↔HSL), `clamp`, `deepCloneGrid`, `getTerminalWidth`.

### Web SVG Generator
Converts images to stylized SVG bar art via a local web server.

Pipeline: **base64 image POST** → `svg-renderer.ts` (sharp resize → background detection → column analysis → edge detection → sparsity filtering → SVG rect generation) → JSON response.

- `src/server.ts` — HTTP server. `POST /api/convert` accepts `{image, options}`, serves `public/` as static files.
- `src/svg-renderer.ts` — `imageToSvg()`: multi-step algorithm (detect background color → analyze column segments → Sobel-like edge detection → sparsity-based column selection with seeded PRNG → classify bars as accent/detail/faint → layered SVG output).
- `public/index.html` — Single-page UI with controls (color presets, sliders for columns/width/height/sparsity/edge sensitivity) and CSS perspective tilt preview.

### Key Patterns
- All internal imports use `.js` extensions (NodeNext module resolution).
- `sharp` is the sole image processing dependency — used in both the CLI converter and SVG renderer.
- The SVG renderer uses a deterministic seeded PRNG (`mulberry32(42)`) for reproducible output.
