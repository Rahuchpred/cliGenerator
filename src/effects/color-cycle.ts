import type { AsciiGrid, EffectFn } from "../types.js";
import { rgbToHsl, hslToRgb, deepCloneGrid } from "../utils.js";

export const colorCycle: EffectFn = (grid, t, intensity) => {
  const result = deepCloneGrid(grid);
  const hueShift = (t * 100 * intensity) % 360;

  for (const row of result) {
    for (const cell of row) {
      const [h, s, l] = rgbToHsl(cell.r, cell.g, cell.b);
      const [r, g, b] = hslToRgb(h + hueShift, s, l);
      cell.r = r;
      cell.g = g;
      cell.b = b;
    }
  }

  return result;
};
