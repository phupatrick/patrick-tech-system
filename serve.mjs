import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/workspace.js", ["workspace.js", "text/javascript; charset=utf-8"]],
  ["/install.js", ["install.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/sw.js", ["sw.js", "text/javascript; charset=utf-8"]],
  ["/manifest.webmanifest", ["manifest.webmanifest", "application/manifest+json"]],
  ["/icon-192.png", ["icon-192.png", "image/png"]],
  ["/icon-512.png", ["icon-512.png", "image/png"]],
]);
const port = Number(process.env.PTC_PORT ?? 4317);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PTC_PORT must be between 1 and 65535.");
}

createServer(async (request, response) => {
  const path = request.url.split("?", 1)[0];
  if (path === "/api/workspace" || path.startsWith("/api/auth/")) {
    try {
      const {default: handler} = path === "/api/workspace"
        ? await import("./api/workspace.js") : await import("./api/auth/[...path].js");
      await handler(request, response);
    } catch (error) {
      console.error("Local request:", error.code || error.name);
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  const file = files.get(path);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  const [name, type] = file;
  try {
    const body = await readFile(new URL("./app/" + name, import.meta.url));
    response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch {
    response.writeHead(500).end();
  }
}).listen(port, "127.0.0.1", () => {
  console.log("Patrick Tech: http://127.0.0.1:" + port + "/");
});
