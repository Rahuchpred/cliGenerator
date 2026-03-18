import sharp from "sharp";
import type { AsciiCell, AsciiGrid } from "./types.js";
import { getTerminalWidth } from "./utils.js";

const DEFAULT_CHARSET = " .:-=+*#%@";

export async function imageToAsciiGrid(
  imagePath: string,
  options: {
    width?: number;
    charset?: string;
    invert?: boolean;
  } = {}
): Promise<AsciiGrid> {
  const targetWidth = options.width || getTerminalWidth();
  const charset = options.charset || DEFAULT_CHARSET;
  const invert = options.invert ?? false;

  const image = sharp(imagePath);
  const metadata = await image.metadata();

  if (!metadata.width || !metadata.height) {
    throw new Error("Could not read image dimensions");
  }

  // Terminal characters are ~2x taller than wide, so halve the height
  const aspectRatio = metadata.height / metadata.width;
  const targetHeight = Math.round(targetWidth * aspectRatio * 0.5);

  const { data, info } = await image
    .resize(targetWidth, targetHeight, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const grid: AsciiGrid = [];

  for (let y = 0; y < info.height; y++) {
    const row: AsciiCell[] = [];
    for (let x = 0; x < info.width; x++) {
      const idx = (y * info.width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3] / 255;

      // Luminance formula (perceived brightness)
      let brightness = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      brightness *= a; // Factor in alpha

      if (invert) {
        brightness = 1 - brightness;
      }

      const charIndex = Math.floor(brightness * (charset.length - 1));
      const char = charset[Math.min(charIndex, charset.length - 1)];

      row.push({
        char,
        r: Math.round(r * a),
        g: Math.round(g * a),
        b: Math.round(b * a),
        brightness,
      });
    }
    grid.push(row);
  }

  return grid;
}
