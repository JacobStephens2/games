import { resolve } from "node:path";
import { type Connect, defineConfig } from "vite";
import { playable } from "./src/games.ts";

const playablePages = new Set(playable.map(({ slug }) => resolve("src", slug, "index.html")));
const input = [resolve("src/index.html"), ...playablePages];
const roundOne = new Set(["/sunset-claim", "/supply-line", "/ice-cut", "/order-ledger"]);

// Preserve existing Round 1 links that omit the slash, including their Seed.
const redirectRoundOne: Connect.NextHandleFunction = (request, response, next) => {
  const url = request.url ?? "";
  const [path] = url.split("?", 1);
  if (!roundOne.has(path)) return next();
  response.writeHead(301, { Location: `${path}/${url.slice(path.length)}` }).end();
};

// Set VOTE_API to the origin of a running Vote API (`npm run api`) to forward /api to it.
// Without one, /api/votes is the empty file in public/api/, as on any static host.
const voteApi = process.env.VOTE_API;
const proxy = voteApi ? { "/api": voteApi } : undefined;

export default defineConfig({
  root: "src",
  publicDir: "../public",
  appType: "mpa",
  server: { proxy },
  preview: { proxy },
  build: {
    rolldownOptions: { input },
    outDir: "../dist",
    emptyOutDir: true,
    manifest: true,
  },
  plugins: [{
    name: "catalog-launch",
    transformIndexHtml: {
      order: "pre",
      handler(_html, { filename }) {
        if (!playablePages.has(resolve(filename))) return;
        return [{ tag: "script", attrs: { type: "module", src: "/kit/catalog-launch.ts" }, injectTo: "head" }];
      },
    },
  }, {
    name: "round-one-redirect",
    configureServer(server) {
      server.middlewares.use(redirectRoundOne);
    },
    configurePreviewServer(server) {
      server.middlewares.use(redirectRoundOne);
    },
  }],
});
