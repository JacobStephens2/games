import { cpSync, globSync } from "node:fs";
import { resolve } from "node:path";
import sirv from "sirv";
import { type Connect, defineConfig } from "vite";

const games = ["sunset-claim", "supply-line", "ice-cut", "order-ledger"];
const roundOne = [...games, "shared"];

// Round 1 HTML references scripts and styles relative to the game directory.
const redirectGame: Connect.NextHandleFunction = (request, response, next) => {
  const url = request.url ?? "";
  const [path] = url.split("?", 1);
  if (!games.some(game => path === `/${game}`)) return next();
  response.writeHead(301, { Location: `${path}/${url.slice(path.length)}` }).end();
};

export default defineConfig({
  root: "src",
  appType: "mpa",
  build: {
    rolldownOptions: { input: globSync("src/**/index.html").map(path => resolve(path)) },
    outDir: "../dist",
    emptyOutDir: true,
  },
  plugins: [{
    name: "round-one",
    configureServer(server) {
      server.middlewares.use(redirectGame);
      for (const dir of roundOne) {
        server.middlewares.use(`/${dir}`, sirv(`prototypes/${dir}`, { dev: true }));
      }
    },
    configurePreviewServer(server) {
      server.middlewares.use(redirectGame);
    },
    writeBundle({ dir }) {
      for (const name of roundOne) {
        cpSync(`prototypes/${name}`, resolve(dir!, name), { recursive: true });
      }
    },
  }],
});
