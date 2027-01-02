import { timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import { hasBoard, scoreRules, type BoardGame } from "../leaderboards.ts";
import { toUSVString } from "node:util";
import { externalGames, playable } from "../games.ts";
import { createVoteLimiter } from "./rate-limit.ts";
import { openVotes, type Vote } from "./votes.ts";

const pages = new Map([
  ...playable.map(({ slug }) => [slug, `games.stephens.page/${slug}`] as const),
  ...externalGames.map(({ slug, url }) => {
    const { hostname, pathname } = new URL(url);
    return [slug, hostname + pathname.replace(/\/$/, "")] as const;
  }),
]);
const feedbackLimit = 500;
const authorNameLimit = 100;
const maxBodyBytes = 16 * 1024;

export interface VoteServerOptions {
  databasePath: string;
  pageViewsPath?: string;
  arcadeCatalogPath?: string;
  feedbackToken?: string;
  trustProxy?: boolean;
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  // Leave the socket open on early return so we can send a 413.
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) return;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function validVoterId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{32}$/.test(value);
}

function optionalText(value: unknown): value is string | undefined {
  return value === undefined || (typeof value === "string" && !value.includes("\0"));
}

function parseVote(body: string): Vote | undefined {
  let data: Record<string, unknown> | null;
  try {
    data = JSON.parse(body);
  } catch {
    return;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return;
  const { voterId, vote, feedback, authorName } = data;
  if (!validVoterId(voterId) || (vote !== 1 && vote !== -1 && vote !== 0)) return;
  if (!optionalText(feedback) || !optionalText(authorName)) return;
  // Match SQLite's UTF-8 representation before comparing a retry to the saved note.
  return {
    voterId, vote,
    authorName: authorName === undefined ? undefined : [...toUSVString(authorName)].slice(0, authorNameLimit).join(""),
    feedback: feedback === undefined ? undefined : [...toUSVString(feedback)].slice(0, feedbackLimit).join(""),
  };
}

function matchesBearer(authorization: string, secret?: string) {
  const token = /^Bearer +(\S+)$/i.exec(authorization)?.[1];
  if (!token || !secret) return false;
  const supplied = Buffer.from(token);
  const expected = Buffer.from(secret);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function clientIp(request: IncomingMessage, trustProxy = false) {
  const peer = request.socket.remoteAddress ?? "unknown";
  if (!trustProxy || peer !== "127.0.0.1") return peer;
  // Apache appends the direct client to any existing chain.
  const chain = request.headers["x-forwarded-for"];
  const client = typeof chain === "string" && chain.split(",").at(-1)?.trim();
  return client && isIP(client) ? client : peer;
}

function parseScore(body: string, game: BoardGame) {
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return;
  }
  if (!data || typeof data !== "object") return;
  const { score, won, runId } = data;
  if (!Number.isFinite(score) || score < 0 || score > Number.MAX_SAFE_INTEGER || typeof won !== "boolean") return;
  if (game !== "order-ledger" && !Number.isInteger(score)) return;
  if (typeof runId !== "string" || !/^[a-f0-9]{32}$/.test(runId)) return;
  if (typeof data.name !== "string") return;
  const name = data.name.normalize("NFC").trim();
  if (!name || [...name].length > 20 || /[<>\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)) return;
  if (game === "sunk-cost") {
    if (!/^[a-zA-Z0-9]{1,3}$/.test(name)) return;
    // Pinball has one high-score table. Raising the ship and cashing
    // out early both rank by dollars, regardless of the win flag.
    return { name: name.toUpperCase(), score, won: false, runId };
  }
  return { name, score, won, runId };
}

// Read one atomic Umami snapshot per response. A missing export leaves clicks intact.
function pageViews(path?: string): Record<string, number> {
  if (!path) return {};
  try {
    const counts = JSON.parse(readFileSync(path, "utf8"));
    return counts ?? {};
  } catch {
    return {};
  }
}

// Arcade Studio publishes the same atomic feed the Catalog uses for search.
// Reserve bundled slugs even if an arcade listing accidentally reuses one.
function arcadeSlugs(path?: string) {
  const slugs = new Set<string>();
  if (!path) return slugs;
  try {
    const data = JSON.parse(readFileSync(path, "utf8"));
    if (Array.isArray(data)) {
      for (const game of data) {
        const slug = game?.slug;
        if (typeof slug === "string" && /^[a-z0-9-]+$/.test(slug) && !pages.has(slug)) slugs.add(slug);
      }
    }
  } catch {
    // A missing or malformed optional feed must not interrupt the main Catalog.
  }
  return slugs;
}

export function createVoteServer(options: VoteServerOptions) {
  const votes = openVotes(options.databasePath);
  function summary(slug: string, voterId: string | undefined, views: Record<string, number>) {
    const tally = votes.summary(slug, voterId);
    const page = pages.get(slug);
    const count = page ? views[page] : votes.arcadeLoads(slug);
    const loads = Number.isSafeInteger(count) && count >= 0 ? count : undefined;
    const launches = tally.launches + (loads ?? 0);
    // Keep the public four-field summary stable. The Catalog requests a browser tally.
    if (voterId && (options.pageViewsPath || !page)) return { ...tally, launches, clicks: tally.launches, loads };
    return { ...tally, launches };
  }

  const scoreLimit = createVoteLimiter();
  const boardReadLimit = createVoteLimiter();
  const retryAfterSeconds = createVoteLimiter();
  // Launches get their own allowance, so browsing the Catalog never uses up a player's Votes.
  const launchRetryAfterSeconds = createVoteLimiter();
  // Tally reads get their own allowance for the same reason.
  const readRetryAfterSeconds = createVoteLimiter();
  const server = createServer((request, response) => {
    response.setHeader("Content-Type", "application/json");
    response.setHeader("Cache-Control", "no-store");
    handle(request, response).catch(() => {
      if (response.destroyed) return;
      response.writeHead(500).end(JSON.stringify({ error: "Vote API unavailable" }));
    });
  });
  server.on("close", votes.close);
  return server;

  async function handle(request: IncomingMessage, response: ServerResponse) {
    function send(status: number, body: unknown) {
      response.writeHead(status).end(JSON.stringify(body));
    }
    const target = request.url ?? "";
    const [path] = target.split("?", 1);
    if (request.method === "GET" && path === "/api/health") {
      return send(200, { ok: true });
    }
    if (request.method === "GET" && path === "/api/feedback") {
      const authorization = request.headers.authorization;
      if (!authorization) {
        response.setHeader("WWW-Authenticate", "Bearer");
        return send(401, { error: "Bearer token required" });
      }
      if (!matchesBearer(authorization, options.feedbackToken)) {
        return send(403, { error: "Forbidden" });
      }
      return send(200, votes.feedback());
    }
    if (request.method === "GET" && path === "/api/votes") {
      const wait = readRetryAfterSeconds(clientIp(request, options.trustProxy));
      if (wait) {
        response.setHeader("Retry-After", wait);
        return send(429, { error: "Too many Vote requests" });
      }
      const voterId = request.headers["x-voter-id"] ?? undefined;
      if (voterId !== undefined && !validVoterId(voterId)) return send(400, { error: "Invalid voterId" });
      const views = pageViews(options.pageViewsPath);
      const slugs = [...pages.keys(), ...arcadeSlugs(options.arcadeCatalogPath)];
      return send(200, Object.fromEntries(slugs.map(slug => [slug, summary(slug, voterId, views)])));
    }
    if (request.method === "GET" && path === "/api/leaderboards") {
      return send(200, { games: Object.keys(scoreRules) });
    }
    const game = path.match(/^\/api\/leaderboards\/([^/]+)$/)?.[1];
    if (game && (request.method === "GET" || request.method === "POST")) {
      if (!hasBoard(game)) return send(404, { error: "Unknown leaderboard" });
      const mode = new URL(target, "http://localhost").searchParams.get("mode") ?? "original";
      if (mode !== "original" && mode !== "remix") return send(400, { error: "Unknown mode" });
      if (game === "sunk-cost" && mode !== "original") return send(400, { error: "Unknown mode" });
      const limit = request.method === "GET" ? boardReadLimit : scoreLimit;
      const wait = limit(clientIp(request, options.trustProxy));
      if (wait) {
        response.setHeader("Retry-After", wait);
        return send(429, { error: "Too many leaderboard requests" });
      }
      if (request.method === "GET") return send(200, votes.leaderboard(game, mode));
      if (request.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
        return send(415, { error: "Expected JSON" });
      }
      const body = await readBody(request);
      if (body === undefined) return send(413, { error: "Request too large" });
      const entry = parseScore(body, game);
      if (!entry) return send(400, { error: "Invalid score or display name" });
      const board = votes.submitScore(game, mode, entry);
      if (!board) return send(409, { error: "This run already has a score" });
      return send(200, board);
    }
    const activity = path.match(/^\/api\/(launches|loads)\/([^/]+)$/);
    if (request.method === "POST" && activity) {
      const [, kind, launchSlug] = activity;
      const wait = launchRetryAfterSeconds(clientIp(request, options.trustProxy));
      if (wait) {
        response.setHeader("Retry-After", wait);
        return send(429, { error: "Too many launches" });
      }
      if ((kind === "loads" || !pages.has(launchSlug)) && !arcadeSlugs(options.arcadeCatalogPath).has(launchSlug)) {
        return send(404, { error: "Unknown game" });
      }
      const body = await readBody(request);
      if (body === undefined) return send(413, { error: "Request too large" });
      if (body !== "") return send(400, { error: "A launch takes no body" });
      if (kind === "loads") votes.recordArcadeLoad(launchSlug);
      else votes.recordLaunch(launchSlug);
      return response.writeHead(204).end();
    }
    const slug = path.match(/^\/api\/votes\/([^/]+)$/)?.[1];
    if (request.method === "PUT" && slug) {
      const wait = retryAfterSeconds(clientIp(request, options.trustProxy));
      if (wait) {
        response.setHeader("Retry-After", wait);
        return send(429, { error: "Too many Vote attempts" });
      }
      if (!pages.has(slug) && !arcadeSlugs(options.arcadeCatalogPath).has(slug)) return send(404, { error: "Unknown game" });
      const body = await readBody(request);
      if (body === undefined) return send(413, { error: "Request too large" });
      const vote = parseVote(body);
      if (!vote) return send(400, { error: "Invalid Vote" });
      votes.cast(slug, vote);
      return send(200, summary(slug, vote.voterId, pageViews(options.pageViewsPath)));
    }
    send(404, { error: "Not found" });
  }
}
