import { cpSync, globSync } from "node:fs";
import { resolve } from "node:path";
import sirv from "sirv";
import { type Connect, defineConfig } from "vite";
import { playable } from "./src/games.ts";

const games = ["sunset-claim", "supply-line", "ice-cut", "order-ledger"];
const input = globSync("src/**/index.html").map(path => resolve(path));
const playablePages = new Set(playable.map(({ slug }) => resolve("src", slug, "index.html")));
// A Vite entry owns its route even while the original files are still present.
const legacy = games.filter(game => !input.includes(resolve("src", game, "index.html")));
const legacyDirs = legacy.length ? [...legacy, "shared"] : [];

// Round 1 HTML references scripts and styles relative to the game directory.
const redirectGame: Connect.NextHandleFunction = (request, response, next) => {
  const url = request.url ?? "";
  const [path] = url.split("?", 1);
  if (!games.some(game => path === `/${game}`)) return next();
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
    name: "round-one",
    configureServer(server) {
      server.middlewares.use(redirectGame);
      for (const dir of legacyDirs) {
        server.middlewares.use(`/${dir}`, sirv(`prototypes/${dir}`, { dev: true }));
      }
    },
    configurePreviewServer(server) {
      server.middlewares.use(redirectGame);
    },
    writeBundle({ dir }) {
      for (const name of legacyDirs) {
        cpSync(`prototypes/${name}`, resolve(dir!, name), { recursive: true });
      }
    },
  }],
});
