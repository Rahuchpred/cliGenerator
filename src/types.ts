export interface AsciiCell {
  char: string;
  r: number;
  g: number;
  b: number;
  brightness: number;
}

export type AsciiGrid = AsciiCell[][];

export interface RenderOptions {
  colorMode: "color" | "grayscale" | "none";
  blockMode: boolean;
  invert: boolean;
}

export interface AnimationOptions {
  effect: string;
  speed: number;
  intensity: number;
}

export interface CliOptions {
  width?: number;
  color: "color" | "grayscale" | "none";
  charset: string;
  invert: boolean;
  animate?: string;
  speed: number;
  intensity: number;
  block: boolean;
}

export type EffectFn = (grid: AsciiGrid, t: number, intensity: number) => AsciiGrid;
