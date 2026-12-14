import { cpSync, globSync } from "node:fs";
import { resolve } from "node:path";
import sirv from "sirv";
import { defineConfig } from "vite";

const roundOne = ["sunset-claim", "supply-line", "ice-cut", "order-ledger", "shared"];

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
      for (const dir of roundOne) {
        server.middlewares.use(`/${dir}`, sirv(`prototypes/${dir}`, { dev: true }));
      }
    },
    writeBundle({ dir }) {
      for (const name of roundOne) {
        cpSync(`prototypes/${name}`, resolve(dir!, name), { recursive: true });
      }
    },
  }],
});
