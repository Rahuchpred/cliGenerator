import chalk from "chalk";
import type { AsciiGrid, RenderOptions } from "./types.js";

export function renderGrid(grid: AsciiGrid, options: RenderOptions): string {
  const lines: string[] = [];

  for (const row of grid) {
    let line = "";
    for (const cell of row) {
      if (options.colorMode === "color") {
        if (options.blockMode) {
          line += chalk.bgRgb(cell.r, cell.g, cell.b)(" ");
        } else {
          line += chalk.rgb(cell.r, cell.g, cell.b)(cell.char);
        }
      } else if (options.colorMode === "grayscale") {
        const g = Math.round(cell.brightness * 255);
        if (options.blockMode) {
          line += chalk.bgRgb(g, g, g)(" ");
        } else {
          line += chalk.rgb(g, g, g)(cell.char);
        }
      } else {
        line += cell.char;
      }
    }
    lines.push(line);
  }

  return lines.join("\n");
}
