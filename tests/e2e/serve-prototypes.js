import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";

const root = new URL("../../prototypes/", import.meta.url);
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

export async function servePrototypes() {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    const file = new URL(`.${path.endsWith("/") ? path + "index.html" : path}`, root);
    const contentType = contentTypes[extname(file.pathname)];
    if (!file.href.startsWith(root.href) || !contentType) {
      response.writeHead(404).end();
      return;
    }

    try {
      const body = await readFile(file);
      response.writeHead(200, { "Content-Type": contentType }).end(body);
    } catch (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return server;
}
