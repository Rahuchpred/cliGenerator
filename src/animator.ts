import type { AsciiGrid, EffectFn, RenderOptions } from "./types.js";
import { renderGrid } from "./renderer.js";
import { colorCycle } from "./effects/color-cycle.js";
import { wave } from "./effects/wave.js";
import { pulse } from "./effects/pulse.js";
import { matrix } from "./effects/matrix.js";

const effects: Record<string, EffectFn> = {
  "color-cycle": colorCycle,
  wave,
  pulse,
  matrix,
};

export function getAvailableEffects(): string[] {
  return Object.keys(effects);
}

export function startAnimation(
  baseGrid: AsciiGrid,
  effectName: string,
  renderOptions: RenderOptions,
  speed: number,
  intensity: number
): void {
  const effect = effects[effectName];
  if (!effect) {
    console.error(
      `Unknown effect: ${effectName}. Available: ${Object.keys(effects).join(", ")}`
    );
    process.exit(1);
  }

  const fps = speed;
  const interval = 1000 / fps;
  let startTime = Date.now();

  // Hide cursor
  process.stdout.write("\x1b[?25l");
  // Clear screen
  process.stdout.write("\x1b[2J");

  const tick = () => {
    const t = (Date.now() - startTime) / 1000;
    const transformedGrid = effect(baseGrid, t, intensity);
    const frame = renderGrid(transformedGrid, renderOptions);

    // Move cursor to home position and write frame
    process.stdout.write("\x1b[H" + frame);
  };

  const intervalId = setInterval(tick, interval);

  // Clean up on exit
  const cleanup = () => {
    clearInterval(intervalId);
    // Show cursor
    process.stdout.write("\x1b[?25h\n");
    process.exit(0);
  };

  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);
}
