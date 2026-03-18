import type { AsciiGrid, EffectFn } from "../types.js";
import { rgbToHsl, hslToRgb, clamp, deepCloneGrid } from "../utils.js";

const CHAR_RAMP = " .:-=+*#%@";

export const wave: EffectFn = (grid, t, intensity) => {
  const result = deepCloneGrid(grid);

  for (let y = 0; y < result.length; y++) {
    for (let x = 0; x < result[y].length; x++) {
      const cell = result[y][x];
      const offset = Math.sin(x * 0.15 + t * 3) * intensity * 0.4;
      const newBrightness = clamp(cell.brightness + offset, 0, 1);

      // Update character based on new brightness
      const charIndex = Math.floor(newBrightness * (CHAR_RAMP.length - 1));
      cell.char = CHAR_RAMP[Math.min(charIndex, CHAR_RAMP.length - 1)];

      // Adjust color brightness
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
