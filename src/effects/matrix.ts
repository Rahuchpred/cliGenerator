import type { AsciiGrid, EffectFn } from "../types.js";
import { deepCloneGrid, clamp } from "../utils.js";

const MATRIX_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789@#$%&";

// Track rain drop positions per column
const drops: Map<number, number[]> = new Map();

function getDrops(cols: number, rows: number): Map<number, number[]> {
  // Initialize or add new drops
  for (let x = 0; x < cols; x++) {
    if (!drops.has(x)) drops.set(x, []);
    const colDrops = drops.get(x)!;

    // Randomly spawn new drops
    if (Math.random() < 0.05) {
      colDrops.push(0);
    }

    // Advance drops
    for (let i = 0; i < colDrops.length; i++) {
      colDrops[i] += 0.5;
    }

    // Remove drops that have fallen off screen
    drops.set(
      x,
      colDrops.filter((d) => d < rows + 10)
    );
  }

  return drops;
}

export const matrix: EffectFn = (grid, t, intensity) => {
  if (grid.length === 0 || grid[0].length === 0) return grid;

  const result = deepCloneGrid(grid);
  const rows = grid.length;
  const cols = grid[0].length;

  const currentDrops = getDrops(cols, rows);

  for (let x = 0; x < cols; x++) {
    const colDrops = currentDrops.get(x) || [];
    for (const dropY of colDrops) {
      const y = Math.floor(dropY);
      if (y >= 0 && y < rows) {
        const cell = result[y][x];

        // Blend matrix effect with original based on intensity
        const randomChar = MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)];
        cell.char = randomChar;

        // Green tint for matrix effect, blended with original
        const blend = intensity * 0.8;
        cell.r = Math.round(cell.r * (1 - blend));
        cell.g = Math.round(clamp(cell.g * (1 - blend) + 255 * blend, 0, 255));
        cell.b = Math.round(cell.b * (1 - blend));
        cell.brightness = clamp(cell.brightness + 0.3 * intensity, 0, 1);
      }

      // Trail effect - dim cells above the drop head
      for (let trail = 1; trail < 6; trail++) {
        const ty = y - trail;
        if (ty >= 0 && ty < rows) {
          const trailCell = result[ty][x];
          const fade = 1 - trail / 6;
          const trailBlend = intensity * 0.4 * fade;
          trailCell.g = Math.round(clamp(trailCell.g + 100 * trailBlend, 0, 255));
        }
      }
    }
  }

  return result;
};
