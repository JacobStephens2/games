import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const localGames = [
  "beltline", "breach-line", "copper-vale", "crown-and-frontier", "deep-vein", "ice-cut",
  "order-ledger", "rift-blade", "sunset-claim", "supply-line", "watchfires",
];

// Follow the branches and source directories for the versions linked by the Catalog.
const sources = {
  ...Object.fromEntries(localGames.map(slug => [slug, {
    repo: "games", branch: "main", paths: [`src/${slug}`, `public/audio/${slug}`],
  }])),
  "card-room": { repo: "card-room", branch: "main", paths: ["site", "core", "games", "catalog/ready.json"] },
  "channel-zero-news": { repo: "channel-zero-news", branch: "master", paths: ["src", "static"] },
  clave: { repo: "clave", branch: "master", paths: ["packages"] },
  "clowder-and-crest": { repo: "clowder-and-crest", branch: "main", paths: ["src", "public", "server"] },
  codex: { repo: "codex-card-time-strategy", branch: "main", paths: ["codex", "src", "server"] },
  patzer: { repo: "patzer", branch: "deploy/stephens", paths: ["web/src", "web/public", "server/src"] },
  "practical-range": { repo: "uspsa-shooter-web", branch: "main", paths: ["src", "styles", "index.html"] },
  "horse-poker": { repo: "bevy-horse-poker", branch: "master", paths: ["src", "web"] },
  "princess-rosie": { repo: "princess-rosie", branch: "main", paths: ["apps/web", "shared/edition"] },
  "the-long-night": { repo: "the-long-night", branch: "prototype/footwork", paths: ["prototype"] },
  "the-public-city": { repo: "the-public-city", branch: "main", paths: ["src", "public", "server"] },
  thereish: { repo: "thereish", branch: "master", paths: ["lib", "assets", "priv", "config"] },
  "until-the-river-freezes": { repo: "ferry-game", branch: "main", paths: ["game"] },
  "wire-report": { repo: "wire-report", branch: "main", paths: ["src", "server"] },
};

const gh = promisify(execFile);
const calendar = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "America/New_York" });
const output = process.argv[2];
if (!output) throw new Error("Usage: node scripts/refresh-game-updates.mjs /path/to/game-updates.json");

let previous = {};
try {
  previous = JSON.parse(await readFile(output, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

async function latestDay({ repo, branch, paths }) {
  let latest = "";
  for (const path of paths) {
    const { stdout } = await gh("gh", [
      "api", "--method", "GET", `repos/JacobStephens2/${repo}/commits`,
      "-f", `sha=${branch}`, "-f", `path=${path}`, "-F", "per_page=1",
      "--jq", ".[0].commit.committer.date // empty",
    ], { timeout: 30_000 });
    if (!stdout.trim()) continue;
    const day = calendar.format(new Date(stdout.trim()));
    if (day > latest) latest = day;
  }
  if (!latest) throw new Error("No commits found for the configured source paths");
  return latest;
}

const entries = await Promise.all(Object.entries(sources).map(async ([slug, source]) => {
  const cached = previous[slug];
  try {
    const day = await latestDay(source);
    return [slug, cached && cached > day ? cached : day];
  } catch (error) {
    console.error(`${slug}: ${error.message}`);
    process.exitCode = 1;
    return [slug, cached];
  }
}));
const next = Object.fromEntries(entries.filter(([, day]) => day));
if (JSON.stringify(next) === JSON.stringify(previous)) {
  if (!process.exitCode) console.log("Game update dates are current");
} else {
  const directory = dirname(output);
  await mkdir(directory, { recursive: true });
  const scratch = await mkdtemp(join(directory, ".refresh-"));
  try {
    const file = join(scratch, "game-updates.json");
    await writeFile(file, JSON.stringify(next, null, 2) + "\n", { mode: 0o644 });
    await rename(file, output);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
  console.log(`Published update dates for ${Object.keys(next).length} games`);
}
