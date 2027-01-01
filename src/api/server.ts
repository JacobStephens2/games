import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import { hasBoard, scoreRules, type BoardGame } from "../leaderboards.ts";
import { toUSVString } from "node:util";
import { externalGames, playable } from "../games.ts";
import { createVoteLimiter } from "./rate-limit.ts";
import { openVotes, type Vote } from "./votes.ts";

const slugs = new Set([...playable, ...externalGames].map(game => game.slug));
const feedbackLimit = 500;
const authorNameLimit = 100;
const maxBodyBytes = 16 * 1024;

export interface VoteServerOptions {
  databasePath: string;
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
  return { name, score, won, runId };
}

export function createVoteServer(options: VoteServerOptions) {
  const votes = openVotes(options.databasePath);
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
      return send(200, Object.fromEntries([...slugs].map(slug => [slug, votes.summary(slug, voterId)])));
    }
    if (request.method === "GET" && path === "/api/leaderboards") {
      return send(200, { games: Object.keys(scoreRules) });
    }
    const game = path.match(/^\/api\/leaderboards\/([^/]+)$/)?.[1];
    if (game && (request.method === "GET" || request.method === "POST")) {
      if (!hasBoard(game)) return send(404, { error: "Unknown leaderboard" });
      const mode = new URL(target, "http://localhost").searchParams.get("mode") ?? "original";
      if (mode !== "original" && mode !== "remix") return send(400, { error: "Unknown mode" });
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
    const launchSlug = path.match(/^\/api\/launches\/([^/]+)$/)?.[1];
    if (request.method === "POST" && launchSlug) {
      const wait = launchRetryAfterSeconds(clientIp(request, options.trustProxy));
      if (wait) {
        response.setHeader("Retry-After", wait);
        return send(429, { error: "Too many launches" });
      }
      if (!slugs.has(launchSlug)) return send(404, { error: "Unknown game" });
      const body = await readBody(request);
      if (body === undefined) return send(413, { error: "Request too large" });
      if (body !== "") return send(400, { error: "A launch takes no body" });
      votes.recordLaunch(launchSlug);
      return response.writeHead(204).end();
    }
    const slug = path.match(/^\/api\/votes\/([^/]+)$/)?.[1];
    if (request.method === "PUT" && slug) {
      const wait = retryAfterSeconds(clientIp(request, options.trustProxy));
      if (wait) {
        response.setHeader("Retry-After", wait);
        return send(429, { error: "Too many Vote attempts" });
      }
      if (!slugs.has(slug)) return send(404, { error: "Unknown game" });
      const body = await readBody(request);
      if (body === undefined) return send(413, { error: "Request too large" });
      const vote = parseVote(body);
      if (!vote) return send(400, { error: "Invalid Vote" });
      votes.cast(slug, vote);
      return send(200, votes.summary(slug, vote.voterId));
    }
    send(404, { error: "Not found" });
  }
}
