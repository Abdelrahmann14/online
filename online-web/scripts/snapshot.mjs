// Saves what the landing page shows from the server as files in public/snapshot,
// for the copy of the site published without a server (GitHub Pages): the newest
// lectures with their covers, the centers with their times, and the team.
// It belongs to every push, so the published copy never falls behind the dashboard.
// Run it with the server up, then commit:
//   npm run snapshot              (http://localhost:8001/api)
//   npm run snapshot -- <api url>
// Only addresses open to every visitor are read, so nothing private can get in.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const api = process.argv[2] ?? "http://localhost:8001/api";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "snapshot");

async function read(path) {
  const res = await fetch(api + path, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res;
}
const files = new Map();
const json = async (path) => {
  const data = await (await read(path)).json();
  files.set(`${path}.json`, JSON.stringify(data));
  return data;
};
const picture = async (path) => files.set(`${path}.jpg`, Buffer.from(await (await read(path)).arrayBuffer()));

const [overview, centers, team] = await Promise.all(["/public/overview", "/public/centers", "/public/team"].map(json));
const covers = new Set(overview.grades.flatMap((g) => g.latest).filter((l) => l.image_version != null).map((l) => l.course_id));
for (const id of covers) await picture(`/public/courses/${id}/image`);
for (const c of centers) if (c.photo_version != null) await picture(`/public/centers/${c.id}/photo`);
// Photos that are already files of the site (config/teamPhotos.ts) are not saved twice.
const known = readFileSync(join(root, "src", "config", "teamPhotos.ts"), "utf8");
for (const m of team) if (!known.includes(`${m.id}@${m.photo_version}`)) await picture(`/public/team/${m.id}/photo`);

// Everything was read: only now is the old copy replaced.
rmSync(out, { recursive: true, force: true });
for (const [path, data] of files) {
  const file = join(out, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}
console.log(`${files.size} files, ${Math.round([...files.values()].reduce((n, d) => n + d.length, 0) / 1024)} KB`);
