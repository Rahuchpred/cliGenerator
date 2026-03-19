import sharp from "sharp";
import { clamp } from "./utils.js";

export interface SvgOptions {
  width: number;
  height: number;
  columns: number;
  accentColor: string;
  grayBase: string;
  barGap: number;
  style: "bars" | "lines";
  bgThreshold?: number;
  sparsity?: number;
  edgeSensitivity?: number;
}

const DEFAULT_OPTIONS: SvgOptions = {
  width: 400,
  height: 300,
  columns: 60,
  accentColor: "#4ade80",
  grayBase: "#bbb",
  style: "bars",
  barGap: 1,
  bgThreshold: 50,
  sparsity: 0.5,
  edgeSensitivity: 0.5,
};

interface ContentSegment {
  startY: number;
  endY: number;
  avgBrightness: number;
  avgR: number;
  avgG: number;
  avgB: number;
  pixelCount: number;
}

interface ColumnAnalysis {
  segments: ContentSegment[];
  edgeStrength: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [
    parseInt(h.substring(0, 2), 16),
    parseInt(h.substring(2, 4), 16),
    parseInt(h.substring(4, 6), 16),
  ];
}

function lerpColor(
  r1: number, g1: number, b1: number,
  r2: number, g2: number, b2: number,
  t: number
): string {
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `rgb(${r},${g},${b})`;
}

// Seeded PRNG (mulberry32) for deterministic output
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Step 1: Auto-detect background color ---

function detectBackgroundColor(
  data: Buffer,
  width: number,
  height: number
): [number, number, number] {
  const samples: [number, number, number][] = [];

  // Sample border pixels: top/bottom 2 rows, left/right 2 columns
  for (let x = 0; x < width; x++) {
    for (let row = 0; row < Math.min(2, height); row++) {
      const idx = (row * width + x) * 4;
      samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
    for (let row = Math.max(0, height - 2); row < height; row++) {
      const idx = (row * width + x) * 4;
      samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  }
  for (let y = 2; y < height - 2; y++) {
    for (let col = 0; col < Math.min(2, width); col++) {
      const idx = (y * width + col) * 4;
      samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
    for (let col = Math.max(0, width - 2); col < width; col++) {
      const idx = (y * width + col) * 4;
      samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  }

  if (samples.length === 0) return [255, 255, 255];

  // Quantize to 4-bit buckets and find most frequent
  const bucketCounts = new Map<string, { count: number; r: number; g: number; b: number }>();
  for (const [r, g, b] of samples) {
    const qr = (r >> 4) << 4;
    const qg = (g >> 4) << 4;
    const qb = (b >> 4) << 4;
    const key = `${qr},${qg},${qb}`;
    const entry = bucketCounts.get(key);
    if (entry) {
      entry.count++;
      entry.r += r;
      entry.g += g;
      entry.b += b;
    } else {
      bucketCounts.set(key, { count: 1, r, g, b });
    }
  }

  let bestBucket = { count: 0, r: 0, g: 0, b: 0 };
  for (const bucket of bucketCounts.values()) {
    if (bucket.count > bestBucket.count) {
      bestBucket = bucket;
    }
  }

  // Check if dominant bucket has sufficient coverage (at least 20%)
  if (bestBucket.count >= samples.length * 0.2) {
    return [
      Math.round(bestBucket.r / bestBucket.count),
      Math.round(bestBucket.g / bestBucket.count),
      Math.round(bestBucket.b / bestBucket.count),
    ];
  }

  // Fallback: sample four corner 3x3 patches
  const cornerPatches: [number, number][] = [
    [0, 0], [width - 3, 0], [0, height - 3], [width - 3, height - 3]
  ];
  let totalR = 0, totalG = 0, totalB = 0, count = 0;
  for (const [cx, cy] of cornerPatches) {
    for (let dy = 0; dy < 3 && cy + dy < height; dy++) {
      for (let dx = 0; dx < 3 && cx + dx < width; dx++) {
        const idx = ((cy + dy) * width + (cx + dx)) * 4;
        totalR += data[idx];
        totalG += data[idx + 1];
        totalB += data[idx + 2];
        count++;
      }
    }
  }

  if (count > 0) {
    return [Math.round(totalR / count), Math.round(totalG / count), Math.round(totalB / count)];
  }

  return [255, 255, 255];
}

function colorDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

// --- Step 2: Multi-segment column analysis ---

function analyzeColumn(
  data: Buffer,
  imgWidth: number,
  imgHeight: number,
  col: number,
  bgColor: [number, number, number],
  bgThreshold: number
): ContentSegment[] {
  const segments: ContentSegment[] = [];
  let inSegment = false;
  let segStartY = 0;
  let segR = 0, segG = 0, segB = 0, segBrightness = 0, segCount = 0;

  for (let y = 0; y <= imgHeight; y++) {
    let isContent = false;
    if (y < imgHeight) {
      const idx = (y * imgWidth + col) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3] / 255;

      if (a > 0.3) {
        const dist = colorDistance(r, g, b, bgColor[0], bgColor[1], bgColor[2]);
        isContent = dist > bgThreshold;
      }

      if (isContent) {
        const brightness = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (!inSegment) {
          inSegment = true;
          segStartY = y;
          segR = 0; segG = 0; segB = 0; segBrightness = 0; segCount = 0;
        }
        segR += r;
        segG += g;
        segB += b;
        segBrightness += brightness;
        segCount++;
      }
    }

    if (inSegment && (!isContent || y === imgHeight)) {
      const endY = y - 1;
      segments.push({
        startY: segStartY,
        endY,
        avgBrightness: segBrightness / segCount,
        avgR: Math.round(segR / segCount),
        avgG: Math.round(segG / segCount),
        avgB: Math.round(segB / segCount),
        pixelCount: segCount,
      });
      inSegment = false;
    }
  }

  // Merge segments separated by < 2px gap (noise filter)
  const merged: ContentSegment[] = [];
  for (const seg of segments) {
    if (merged.length > 0) {
      const prev = merged[merged.length - 1];
      if (seg.startY - prev.endY <= 2) {
        // Merge
        const totalCount = prev.pixelCount + seg.pixelCount;
        prev.endY = seg.endY;
        prev.avgBrightness = (prev.avgBrightness * prev.pixelCount + seg.avgBrightness * seg.pixelCount) / totalCount;
        prev.avgR = Math.round((prev.avgR * prev.pixelCount + seg.avgR * seg.pixelCount) / totalCount);
        prev.avgG = Math.round((prev.avgG * prev.pixelCount + seg.avgG * seg.pixelCount) / totalCount);
        prev.avgB = Math.round((prev.avgB * prev.pixelCount + seg.avgB * seg.pixelCount) / totalCount);
        prev.pixelCount = totalCount;
        continue;
      }
    }
    merged.push({ ...seg });
  }

  // Discard segments < 2px tall
  return merged.filter(s => (s.endY - s.startY) >= 2);
}

// --- Step 3: Edge detection / contrast scoring ---

function computeEdgeStrengths(
  data: Buffer,
  imgWidth: number,
  imgHeight: number,
  bgColor: [number, number, number],
  bgThreshold: number,
  sensitivity: number
): number[] {
  // Pre-compute per-column brightness arrays and content masks
  const colBrightness: number[][] = [];
  const colIsContent: boolean[][] = [];
  for (let x = 0; x < imgWidth; x++) {
    const brightness: number[] = [];
    const content: boolean[] = [];
    for (let y = 0; y < imgHeight; y++) {
      const idx = (y * imgWidth + x) * 4;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      const a = data[idx + 3] / 255;
      brightness.push((0.299 * r + 0.587 * g + 0.114 * b) / 255);
      content.push(a > 0.3 && colorDistance(r, g, b, bgColor[0], bgColor[1], bgColor[2]) > bgThreshold);
    }
    colBrightness.push(brightness);
    colIsContent.push(content);
  }

  const edgeStrengths: number[] = [];
  let maxEdge = 0;

  for (let x = 0; x < imgWidth; x++) {
    // Horizontal Sobel-like: compare brightness to neighbors x-1 and x+1
    let horizDiff = 0;
    let horizCount = 0;
    for (let y = 0; y < imgHeight; y++) {
      const left = x > 0 ? colBrightness[x - 1][y] : colBrightness[x][y];
      const right = x < imgWidth - 1 ? colBrightness[x + 1][y] : colBrightness[x][y];
      horizDiff += Math.abs(right - left);
      horizCount++;
    }
    const avgHorizDiff = horizCount > 0 ? horizDiff / horizCount : 0;

    // Count vertical content↔background transitions
    let transitions = 0;
    for (let y = 1; y < imgHeight; y++) {
      if (colIsContent[x][y] !== colIsContent[x][y - 1]) {
        transitions++;
      }
    }
    const normalizedTransitions = transitions / Math.max(1, imgHeight * 0.1);

    // Combine: weight by sensitivity
    const raw = avgHorizDiff * 3 * (0.5 + sensitivity) + normalizedTransitions * 0.5 * (0.5 + sensitivity);
    edgeStrengths.push(raw);
    if (raw > maxEdge) maxEdge = raw;
  }

  // Normalize to 0–1
  if (maxEdge > 0) {
    for (let i = 0; i < edgeStrengths.length; i++) {
      edgeStrengths[i] = clamp(edgeStrengths[i] / maxEdge, 0, 1);
    }
  }

  return edgeStrengths;
}

// --- Step 4: Sparsity / column selection ---

function selectColumns(
  edgeStrengths: number[],
  sparsity: number,
  rng: () => number
): boolean[] {
  const keep: boolean[] = [];
  let skipBias = 0;

  // Thresholds adjusted by sparsity: higher sparsity = more aggressive thinning
  const edgeKeepThreshold = 0.5 - sparsity * 0.2;     // 0.3–0.5
  const moderateThreshold = 0.2 - sparsity * 0.1;      // 0.1–0.2
  const moderateKeepRate = 0.7 - sparsity * 0.3;        // 0.4–0.7
  const interiorKeepRate = 0.35 - sparsity * 0.25;      // 0.1–0.35

  for (let x = 0; x < edgeStrengths.length; x++) {
    const e = edgeStrengths[x];

    if (e >= edgeKeepThreshold) {
      // Strong edge: always keep
      keep.push(true);
      skipBias = 1 + Math.round(sparsity);
    } else if (e >= moderateThreshold) {
      // Moderate edge: keep proportionally
      if (skipBias > 0) {
        keep.push(false);
        skipBias--;
      } else {
        const kept = rng() < moderateKeepRate;
        keep.push(kept);
        if (kept) skipBias = 1;
      }
    } else {
      // Interior: sparse
      if (skipBias > 0) {
        keep.push(false);
        skipBias--;
      } else {
        const kept = rng() < interiorKeepRate;
        keep.push(kept);
        if (kept) skipBias = 1 + Math.round(sparsity);
      }
    }
  }

  return keep;
}

// --- Step 5 & 6: Bar properties + SVG generation ---

type BarType = "accent" | "detail" | "faint";

function classifyBar(edgeStrength: number, avgBrightness: number): BarType {
  const darkness = 1 - avgBrightness;
  if (edgeStrength > 0.4 && darkness > 0.25) return "accent";
  if (edgeStrength > 0.15 || darkness > 0.3) return "detail";
  return "faint";
}

export async function imageToSvg(
  imageBuffer: Buffer,
  userOptions: Partial<SvgOptions> = {}
): Promise<string> {
  const opts = { ...DEFAULT_OPTIONS, ...userOptions };
  const bgThreshold = opts.bgThreshold ?? 50;
  const sparsity = clamp(opts.sparsity ?? 0.5, 0, 1);
  const edgeSensitivity = clamp(opts.edgeSensitivity ?? 0.5, 0, 1);

  const image = sharp(imageBuffer);
  const metadata = await image.metadata();
  if (!metadata.width || !metadata.height) {
    throw new Error("Could not read image dimensions");
  }

  // Resize to number of columns wide, proportional height
  const aspectRatio = metadata.height / metadata.width;
  const resizedHeight = Math.round(opts.columns * aspectRatio);

  const { data, info } = await image
    .resize(opts.columns, resizedHeight, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const imgW = info.width;
  const imgH = info.height;

  // Step 1: Detect background color
  const bgColor = detectBackgroundColor(data, imgW, imgH);

  // Step 2: Analyze each column for segments
  const columnAnalyses: ColumnAnalysis[] = [];
  for (let x = 0; x < imgW; x++) {
    const segments = analyzeColumn(data, imgW, imgH, x, bgColor, bgThreshold);
    columnAnalyses.push({ segments, edgeStrength: 0 });
  }

  // Step 3: Edge detection
  const edgeStrengths = computeEdgeStrengths(data, imgW, imgH, bgColor, bgThreshold, edgeSensitivity);
  for (let x = 0; x < imgW; x++) {
    columnAnalyses[x].edgeStrength = edgeStrengths[x];
  }

  // Step 4: Column selection via sparsity
  const rng = mulberry32(42);
  const keepColumn = selectColumns(edgeStrengths, sparsity, rng);

  // Scale factors to map image coords to SVG coords
  const scaleX = opts.width / imgW;
  const scaleY = opts.height / imgH;

  const [accentR, accentG, accentB] = hexToRgb(opts.accentColor);

  // Layer arrays: faint → detail → accent → circles (back to front)
  const faintBars: string[] = [];
  const detailBars: string[] = [];
  const accentBars: string[] = [];
  const circles: string[] = [];

  for (let x = 0; x < imgW; x++) {
    if (!keepColumn[x]) continue;

    const col = columnAnalyses[x];
    if (col.segments.length === 0) continue;

    const svgX = x * scaleX;
    const colWidth = scaleX;

    for (const seg of col.segments) {
      const svgTopY = seg.startY * scaleY;
      const svgHeight = (seg.endY - seg.startY) * scaleY;
      if (svgHeight < 2) continue;

      const barType = classifyBar(col.edgeStrength, seg.avgBrightness);
      const darkness = 1 - seg.avgBrightness;

      let barWidth: number;
      let color: string;

      switch (barType) {
        case "accent": {
          // 60–90% of column width
          barWidth = colWidth * (0.6 + darkness * 0.3);
          // Blend from gray toward accent color based on edge strength
          const blendT = clamp((col.edgeStrength - 0.4) / 0.4, 0.3, 1);
          color = lerpColor(153, 153, 153, accentR, accentG, accentB, blendT);
          break;
        }
        case "detail": {
          // 20–50% of column width
          barWidth = colWidth * (0.2 + darkness * 0.3);
          // Gray #999–#bbb
          const grayVal = Math.round(153 + (1 - darkness) * 34);
          color = `rgb(${grayVal},${grayVal},${grayVal})`;
          break;
        }
        case "faint": {
          // 1px–15% of column width
          barWidth = Math.max(1, colWidth * 0.15 * darkness * 2);
          // Light gray #ccc–#ddd
          const grayVal = Math.round(204 + (1 - darkness) * 17);
          color = `rgb(${grayVal},${grayVal},${grayVal})`;
          break;
        }
      }

      barWidth = Math.max(1, barWidth);
      const barX = svgX + (colWidth - barWidth) / 2;
      const rx = Math.min(barWidth / 2, 2);

      const rect = `  <rect x="${barX.toFixed(1)}" y="${svgTopY.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${svgHeight.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${color}"/>`;

      switch (barType) {
        case "faint": faintBars.push(rect); break;
        case "detail": detailBars.push(rect); break;
        case "accent": accentBars.push(rect); break;
      }

      // Circle accents
      if (barType === "accent") {
        // Top circle: always on accent bars
        const topCx = barX + barWidth / 2;
        const topCy = svgTopY - 3;
        const topR = 1 + col.edgeStrength * 1.5;
        circles.push(`  <circle cx="${topCx.toFixed(1)}" cy="${topCy.toFixed(1)}" r="${topR.toFixed(1)}" fill="${color}"/>`);
        // Bottom circle: 40% chance
        if (rng() < 0.4) {
          const botCy = svgTopY + svgHeight + 3;
          circles.push(`  <circle cx="${topCx.toFixed(1)}" cy="${botCy.toFixed(1)}" r="${topR.toFixed(1)}" fill="${color}"/>`);
        }
      } else if (barType === "detail" && rng() < 0.15) {
        // Small circle at top of detail bars, 15% chance
        const cx = svgX + colWidth / 2;
        const cy = svgTopY - 2;
        const cr = 0.8 + rng() * 0.7;
        circles.push(`  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${cr.toFixed(1)}" fill="${color}"/>`);
      }
    }
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${opts.width} ${opts.height}" width="${opts.width}" height="${opts.height}">`,
    ...faintBars,
    ...detailBars,
    ...accentBars,
    ...circles,
    `</svg>`,
  ].join("\n");

  return svg;
}
