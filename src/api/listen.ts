import { once } from "node:events";
import type { Server } from "node:http";

/** Starts a server on a free loopback port and resolves its origin. Tests use it to reach a server they own. */
export async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP port");
  return `http://127.0.0.1:${address.port}`;
}
