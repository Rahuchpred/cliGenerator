import { Command } from "commander";
import { imageToAsciiGrid } from "./converter.js";
import { renderGrid } from "./renderer.js";
import { startAnimation, getAvailableEffects } from "./animator.js";
import type { CliOptions, RenderOptions } from "./types.js";

const program = new Command();

program
  .name("cligen")
  .description("Convert images to animated ASCII art")
  .version("1.0.0")
  .argument("<image>", "Path to image file")
  .option("-w, --width <number>", "Output width in characters")
  .option(
    "-c, --color <mode>",
    "Color mode: color, grayscale, none",
    "color"
  )
  .option("--charset <chars>", "Character ramp from dark to light", " .:-=+*#%@")
  .option("--invert", "Invert brightness", false)
  .option(
    "-a, --animate <effect>",
    `Animation effect: ${getAvailableEffects().join(", ")}`
  )
  .option("-s, --speed <fps>", "Animation FPS", "15")
  .option("-i, --intensity <value>", "Effect intensity 0-1", "0.5")
  .option("--block", "Use block characters for 2x fidelity", false)
  .action(async (imagePath: string, opts: Record<string, string | boolean | undefined>) => {
    const options: CliOptions = {
      width: opts.width ? parseInt(opts.width as string, 10) : undefined,
      color: (opts.color as CliOptions["color"]) || "color",
      charset: (opts.charset as string) || " .:-=+*#%@",
      invert: opts.invert as boolean,
      animate: opts.animate as string | undefined,
      speed: parseFloat(opts.speed as string) || 15,
      intensity: parseFloat(opts.intensity as string) || 0.5,
      block: opts.block as boolean,
    };

    try {
      const grid = await imageToAsciiGrid(imagePath, {
        width: options.width,
        charset: options.charset,
        invert: options.invert,
      });

      const renderOptions: RenderOptions = {
        colorMode: options.color,
        blockMode: options.block,
        invert: options.invert,
      };

      if (options.animate) {
        startAnimation(
          grid,
          options.animate,
          renderOptions,
          options.speed,
          options.intensity
        );
      } else {
        console.log(renderGrid(grid, renderOptions));
      }
    } catch (err) {
      console.error(
        `Error: ${err instanceof Error ? err.message : String(err)}`
      );
      process.exit(1);
    }
  });

program.parse();
