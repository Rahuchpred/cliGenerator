import type { AsciiGrid, EffectFn } from "../types.js";
import { rgbToHsl, hslToRgb, clamp, deepCloneGrid } from "../utils.js";

const CHAR_RAMP = " .:-=+*#%@";

export const pulse: EffectFn = (grid, t, intensity) => {
  const result = deepCloneGrid(grid);
  const multiplier = 1 + Math.sin(t * 4) * intensity * 0.5;

  for (const row of result) {
    for (const cell of row) {
      const newBrightness = clamp(cell.brightness * multiplier, 0, 1);

      const charIndex = Math.floor(newBrightness * (CHAR_RAMP.length - 1));
      cell.char = CHAR_RAMP[Math.min(charIndex, CHAR_RAMP.length - 1)];

      const [h, s, _l] = rgbToHsl(cell.r, cell.g, cell.b);
      const [r, g, b] = hslToRgb(h, s, clamp(newBrightness, 0, 1));
      cell.r = r;
      cell.g = g;
      cell.b = b;
      cell.brightness = newBrightness;
    }
  }

  return result;
};
