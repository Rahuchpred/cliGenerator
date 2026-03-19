import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { imageToSvg } from "./svg-renderer.js";

const PORT = 3000;
const PUBLIC_DIR = path.resolve(import.meta.dirname, "../public");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
};

function serveStatic(res: http.ServerResponse, filePath: string) {
  const ext = path.extname(filePath);
  const mime = MIME_TYPES[ext] || "application/octet-stream";

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": mime });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  // CORS headers
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(200);
    res.end();
    return;
  }

  // API: convert image to SVG
  if (req.method === "POST" && req.url === "/api/convert") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      try {
        const payload = JSON.parse(body);
        const imageData = payload.image; // base64 data URL
        const options = payload.options || {};

        // Strip data URL prefix
        const base64 = imageData.replace(/^data:image\/\w+;base64,/, "");
        const buffer = Buffer.from(base64, "base64");

        const svg = await imageToSvg(buffer, {
          width: options.width || 400,
          height: options.height || 300,
          columns: options.columns || 60,
          accentColor: options.accentColor || "#4ade80",
          sparsity: options.sparsity ?? 0.5,
          edgeSensitivity: options.edgeSensitivity ?? 0.5,
        });

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ svg }));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : "Unknown error",
          })
        );
      }
    });
    return;
  }

  // Static files
  let filePath = req.url === "/" ? "/index.html" : req.url || "/index.html";
  serveStatic(res, path.join(PUBLIC_DIR, filePath));
});

server.listen(PORT, () => {
  console.log(`\n  SVG Bar Art Generator running at:\n`);
  console.log(`  → http://localhost:${PORT}\n`);
});
