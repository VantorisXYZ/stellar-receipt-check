import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const files = {
  "/": "index.html",
  "/index.html": "index.html",
  "/check.mjs": "check.mjs",
  "/ui.mjs": "ui.mjs",
  ...Object.fromEntries(
    "lookup.mjs reconcile.mjs fixture.json icons.svg inter.woff2 wave.svg"
      .split(" ")
      .map((s) => ["/" + s, s]),
  ),
  "/mark.svg": "mark.svg",
  "/examples.json": "examples.json",
  "/style.css": "style.css",
};
const types = {
  html: "text/html",
  woff2: "font/woff2",
  css: "text/css",
  mjs: "text/javascript",
  svg: "image/svg+xml",
  json: "application/json",
};
createServer(async (req, res) => {
  try {
    const name = files[req.url.split("?")[0]];
    if (typeof name !== "string") throw Error();
    const b = await readFile(new URL(name, import.meta.url));
    res.writeHead(200, {
      "Content-Type": types[name.split(".").pop()] + "; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(b);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(8788, "127.0.0.1", () => console.log("Open http://127.0.0.1:8788/"));
