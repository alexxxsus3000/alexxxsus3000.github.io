// scripts/archive-season.js
// Формирует контрольный сезонный ТОП в data/archives/ и сбрасывает глобальный рейтинг в Firebase (3 раза в год)

import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG } from "../js/config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const ARCHIVES_DIR = path.join(ROOT_DIR, "data", "archives");

function getFirebaseUrl(nodePath) {
  const base = String(CONFIG.firebaseDbUrl || "").replace(/\/+$/, "");
  const clean = String(nodePath || "").replace(/^\/+|\/+$/g, "");
  return `${base}/${clean}.json`;
}

function getPreviousSeasonId(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1; // 1..12
  // Сброс 1 января (S3 прошлого года), 1 мая (S1 текущего), 1 сентября (S2 текущего)
  if (month <= 4) return `${year - 1}-S3`;
  if (month <= 8) return `${year}-S1`;
  return `${year}-S2`;
}

async function fbGet(nodePath) {
  const res = await fetch(getFirebaseUrl(nodePath), { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Firebase GET ${nodePath} failed: HTTP ${res.status}`);
  }
  return res.json();
}

async function fbPut(nodePath, data) {
  const res = await fetch(getFirebaseUrl(nodePath), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  if (!res.ok) {
    throw new Error(`Firebase PUT ${nodePath} failed: HTTP ${res.status}`);
  }
  return res.json();
}

async function main() {
  const seasonArg = process.argv.find((a) => a.startsWith("--season="));
  const seasonId = seasonArg ? seasonArg.split("=")[1].trim() : getPreviousSeasonId();

  const [rawChars, rawStats] = await Promise.all([
    fbGet(CONFIG.charactersPath),
    fbGet(CONFIG.statsPath).catch(() => ({ TotalRuns: 0 }))
  ]);

  const list = Array.isArray(rawChars)
    ? rawChars.filter(Boolean)
    : Object.values(rawChars || {}).filter(Boolean);

  const sortedTop = list
    .map((c) => ({
      name: String(c.Name ?? c.name ?? "").trim(),
      imageUrl: String(c.ImageUrl ?? c.imageUrl ?? "").trim(),
      globalScore: Math.round((Number(c.GlobalScore ?? 0) || 0) * 10) / 10,
      totalVotes: Math.max(0, Math.floor(Number(c.TotalVotes ?? 0) || 0))
    }))
    .filter((c) => c.name && c.totalVotes > 0)
    .sort((a, b) => {
      if (b.globalScore !== a.globalScore) return b.globalScore - a.globalScore;
      return b.totalVotes - a.totalVotes;
    })
    .map((c, idx) => ({
      rank: idx + 1,
      ...c
    }));

  const snapshot = {
    season: seasonId,
    archivedAt: new Date().toISOString(),
    totalParticipants: Number(rawStats?.TotalRuns ?? rawStats?.totalRuns ?? 0) || 0,
    charactersCount: sortedTop.length,
    top: sortedTop
  };

  await fsp.mkdir(ARCHIVES_DIR, { recursive: true });
  const archiveFile = path.join(ARCHIVES_DIR, `${seasonId}.json`);
  await fsp.writeFile(archiveFile, JSON.stringify(snapshot, null, 2) + "\n", "utf8");

  const indexPath = path.join(ARCHIVES_DIR, "index.json");
  let indexList = [];
  try {
    const existingIndex = JSON.parse(await fsp.readFile(indexPath, "utf8"));
    if (Array.isArray(existingIndex)) indexList = existingIndex;
  } catch (_) {}

  const filtered = indexList.filter((item) => item?.season !== seasonId);
  filtered.unshift({
    season: seasonId,
    archivedAt: snapshot.archivedAt,
    totalParticipants: snapshot.totalParticipants,
    charactersCount: snapshot.charactersCount,
    file: `data/archives/${seasonId}.json`
  });
  await fsp.writeFile(indexPath, JSON.stringify(filtered, null, 2) + "\n", "utf8");

  // Сбрасываем очки и голоса в Firebase для нового сезона
  const resetPayload = list.map((c, idx) => ({
    Id: Number(c.Id ?? idx + 1) || idx + 1,
    Name: String(c.Name ?? c.name ?? ""),
    ImageUrl: String(c.ImageUrl ?? c.imageUrl ?? ""),
    GlobalScore: 0,
    TotalVotes: 0,
    SessionScore: 0,
    Misses: 0,
    IsFavorite: false,
    IsDropped: false
  }));

  if (resetPayload.length > 0) {
    await fbPut(CONFIG.charactersPath, resetPayload);
  }
  await fbPut(CONFIG.statsPath, { TotalRuns: 0, LastResetSeason: seasonId });
  await fbPut(CONFIG.submissionsPath || "submissions", null);

  console.log(
    `[OK] Сезон ${seasonId} сохранён в data/archives/${seasonId}.json (${sortedTop.length} персонажей). Глобальный рейтинг сброшен.`
  );
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});
