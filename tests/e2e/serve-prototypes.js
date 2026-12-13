import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";
import { pathToFileURL } from "node:url";

const root = new URL("../../prototypes/", import.meta.url);
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

export async function servePrototypes(port = 0) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const path = url.pathname;
    const needsSlash = !path.endsWith("/") && !extname(path);
    const canonicalPath = needsSlash ? path + "/" : path;
    const file = new URL(`.${canonicalPath.endsWith("/") ? canonicalPath + "index.html" : canonicalPath}`, root);
    const contentType = contentTypes[extname(file.pathname)];
    if (!file.href.startsWith(root.href) || !contentType) {
      response.writeHead(404).end();
      return;
    }

    try {
      const body = await readFile(file);
      if (needsSlash) {
        response.writeHead(301, { Location: canonicalPath + url.search }).end();
        return;
      }
      response.writeHead(200, { "Content-Type": contentType }).end(body);
    } catch (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = await servePrototypes(8000);
  console.log(`Listening on http://127.0.0.1:${server.address().port}/`);
}
