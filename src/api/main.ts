import { homedir } from "node:os";
import { join } from "node:path";
import { createVoteServer } from "./server.ts";

// The database and its journal can contain private Feedback.
process.umask(0o077);
const server = createVoteServer({
  databasePath: process.env.VOTES_DB_PATH || join(homedir(), ".games-votes.sqlite"),
  arcadeCatalogPath: process.env.ARCADE_CATALOG_PATH,
  pageViewsPath: process.env.GAME_VIEWS_PATH,
  feedbackToken: process.env.FEEDBACK_TOKEN,
  trustProxy: process.env.TRUST_PROXY === "1",
});

server.listen(Number(process.env.PORT ?? 8787), "127.0.0.1", () => {
  const address = server.address();
  if (address && typeof address !== "string") {
    console.log(`Vote API listening at http://${address.address}:${address.port}/api`);
  }
});
process.once("SIGINT", () => server.close());
process.once("SIGTERM", () => server.close());
