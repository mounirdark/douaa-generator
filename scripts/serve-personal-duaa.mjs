import { createServer } from "node:http";
import { Readable } from "node:stream";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { handleRequest } from "../api/personal-duaa.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const port = Number(process.env.PORT || 8000);
const address = `http://127.0.0.1:${port}`;
const mime = new Map(Object.entries({
  ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript",
  ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".pdf": "application/pdf",
  ".woff2": "font/woff2"
}));

function rateLimit(limit) {
  let startsAt = 0;
  let requests = 0;
  return { limit() {
    if (Date.now() - startsAt >= 60000) {
      startsAt = Date.now();
      requests = 0;
    }
    return { success: ++requests <= limit };
  } };
}

const env = { ...process.env, SITE_ORIGIN: undefined, CLIENT_LIMIT: rateLimit(5), SITE_LIMIT: rateLimit(60) };
createServer(async (req, res) => {
  try {
    const origin = req.headers.host === `localhost:${port}` ? `http://localhost:${port}` : address;
    const url = new URL(req.url, origin);
    if (url.pathname === "/api/personal-duaa") {
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(req.method === "POST" && { body: Readable.toWeb(req), duplex: "half" })
      });
      const response = await handleRequest(request, env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
      return;
    }

    const pathname = decodeURIComponent(url.pathname);
    if (pathname.split("/").some((part) => part.startsWith(".")) ||
        /^\/(?:api|scripts|node_modules|artifacts|docs)(?:\/|$)/.test(pathname) ||
        !["GET", "HEAD"].includes(req.method)) {
      res.writeHead(404).end();
      return;
    }
    const filename = resolve(root, `.${pathname}`, ...(pathname.endsWith("/") ? ["index.html"] : []));
    const type = mime.get(extname(filename));
    if (!filename.startsWith(root) || !type || !(await stat(filename)).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": type, "X-Content-Type-Options": "nosniff" });
    if (req.method === "HEAD") res.end();
    else createReadStream(filename).on("error", () => res.destroy()).pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  }
}).listen(port, "127.0.0.1", () => console.log(address));
