// js/storage.js
// Работа с Firebase Realtime Database с сохранением старого формата JSON и безопасным слиянием

import { CONFIG } from "../config.js";

function normalizeName(name) {
  return String(name ?? "").trim().toLowerCase();
}

function toFileName(val) {
  const str = String(val ?? "").trim();
  if (!str) return "";
  const parts = str.split("/");
  return parts[parts.length - 1];
}

function getUrl(path) {
  const base = String(CONFIG.firebaseDbUrl || "").replace(/\/+$/, "");
  const cleanPath = String(path || "").replace(/^\/+|\/+$/g, "");
  return `${base}/${cleanPath}.json`;
}

export function fromFirebaseCharacter(raw, fallbackId = 1) {
  if (!raw || typeof raw !== "object") return null;
  const name = String(raw.Name ?? raw.name ?? "").trim();
  if (!name) return null;

  return {
    id: Number(raw.Id ?? raw.id ?? fallbackId) || fallbackId,
    name,
    imageUrl: toFileName(raw.ImageUrl ?? raw.imageUrl ?? raw.bubbleImage ?? raw.image ?? ""),
    globalScore: Math.round((Number(raw.GlobalScore ?? 0) || 0) * 10) / 10,
    totalVotes: Math.max(0, Math.floor(Number(raw.TotalVotes ?? 0) || 0)),
    sessionScore: Math.max(0, Math.floor(Number(raw.SessionScore ?? 0) || 0)),
    misses: Math.max(0, Math.floor(Number(raw.Misses ?? 0) || 0)),
    isFavorite: Boolean(raw.IsFavorite ?? false),
    isDropped: Boolean(raw.IsDropped ?? false)
  };
}

export function toFirebaseCharacter(item, id) {
  return {
    Id: id,
    Name: String(item.name ?? item.Name ?? ""),
    ImageUrl: toFileName(item.imageUrl ?? item.ImageUrl ?? item.bubbleImage ?? item.image ?? ""),
    GlobalScore: Math.round((Number(item.globalScore ?? item.GlobalScore ?? 0) || 0) * 10) / 10,
    TotalVotes: Math.max(0, Math.floor(Number(item.totalVotes ?? item.TotalVotes ?? 0) || 0)),
    SessionScore: Math.max(0, Math.floor(Number(item.sessionScore ?? item.SessionScore ?? 0) || 0)),
    Misses: Math.max(0, Math.floor(Number(item.misses ?? item.Misses ?? 0) || 0)),
    IsFavorite: Boolean(item.isFavorite ?? item.IsFavorite ?? false),
    IsDropped: Boolean(item.isDropped ?? item.IsDropped ?? false)
  };
}

export async function fetchGlobalCharacters() {
  const res = await fetch(getUrl(CONFIG.charactersPath), { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Firebase GET characters failed: HTTP ${res.status}`);
  }

  const text = await res.text();
  if (!text || text.trim().startsWith("<")) {
    throw new Error("Firebase returned HTML/non-JSON response");
  }

  const parsed = JSON.parse(text);
  if (!parsed) return [];

  const list = Array.isArray(parsed) ? parsed : Object.values(parsed);
  return list
    .filter(Boolean)
    .map((item, idx) => fromFirebaseCharacter(item, idx + 1))
    .filter(Boolean);
}

export async function fetchTotalRuns() {
  const res = await fetch(getUrl(CONFIG.statsPath), { cache: "no-store" });
  if (!res.ok) return 0;

  const text = await res.text();
  if (!text || text.trim().startsWith("<")) return 0;

  const stats = JSON.parse(text);
  return Number(stats?.TotalRuns ?? stats?.totalRuns ?? 0) || 0;
}

export async function incrementTotalRuns() {
  const current = await fetchTotalRuns();
  const nextTotal = current + 1;

  const res = await fetch(getUrl(CONFIG.statsPath), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ TotalRuns: nextTotal })
  });

  if (!res.ok) {
    throw new Error(`Firebase PUT stats failed: HTTP ${res.status}`);
  }

  return nextTotal;
}

export async function fetchUserSubmission(voterKey) {
  if (!voterKey) return null;
  const path = `${CONFIG.submissionsPath || "submissions"}/${voterKey}`;
  const res = await fetch(getUrl(path), { cache: "no-store" });
  if (!res.ok) return null;

  const text = await res.text();
  if (!text || text.trim() === "null" || text.trim().startsWith("<")) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
}

async function saveUserSubmission(voterKey, entries) {
  if (!voterKey) return;
  const path = `${CONFIG.submissionsPath || "submissions"}/${voterKey}`;
  await fetch(getUrl(path), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      updatedAt: Date.now(),
      entries
    })
  });
}

export async function saveSessionToGlobalRating(
  sessionResults,
  scoredItems = [],
  manifestCharacters = [],
  voterKey = null
) {
  if (!Array.isArray(sessionResults) || sessionResults.length === 0) {
    return { ok: false, reason: "empty_session" };
  }

  const [existing, prevSubmission] = await Promise.all([
    fetchGlobalCharacters(),
    fetchUserSubmission(voterKey)
  ]);

  const byName = new Map();

  for (const item of existing) {
    const key = normalizeName(item.name);
    if (key) byName.set(key, { ...item });
  }

  for (const mChar of manifestCharacters) {
    const key = normalizeName(mChar.name);
    if (!key) continue;
    const fileName = toFileName(mChar.bubbleImage || mChar.image || mChar.imageUrl || "");

    if (!byName.has(key)) {
      byName.set(key, {
        id: byName.size + 1,
        name: String(mChar.name).trim(),
        imageUrl: fileName,
        globalScore: 0,
        totalVotes: 0,
        sessionScore: 0,
        misses: 0,
        isFavorite: false,
        isDropped: false
      });
    } else if (fileName) {
      byName.get(key).imageUrl = fileName;
    }
  }

  // Если пользователь уже голосовал ранее — откатываем его прошлые очки перед записью новых
  const prevEntries = prevSubmission?.entries && typeof prevSubmission.entries === "object"
    ? prevSubmission.entries
    : null;
  const isUpdate = Boolean(prevEntries);

  if (prevEntries) {
    for (const [charKey, prevScore] of Object.entries(prevEntries)) {
      const target = byName.get(charKey);
      if (!target) continue;
      target.globalScore = Math.max(
        0,
        Math.round((target.globalScore - (Number(prevScore) || 0)) * 10) / 10
      );
      target.totalVotes = Math.max(0, target.totalVotes - 1);
    }
  }

  const gainedByName = new Map();
  for (const entry of scoredItems) {
    const key = normalizeName(entry.hero?.name);
    if (key) {
      gainedByName.set(key, {
        gainedScore: Number(entry.gainedScore) || 0,
        rank: Number(entry.rank) || 0
      });
    }
  }

  const newEntries = Object.create(null);

  sessionResults.forEach((hero, idx) => {
    const key = normalizeName(hero.name);
    if (!key) return;

    const target = byName.get(key);
    if (!target) return;

    const info = gainedByName.get(key) || {
      gainedScore: Number(hero.points) || 1.0,
      rank: hero.sessionScore || idx + 1
    };

    target.globalScore = Math.round((target.globalScore + info.gainedScore) * 10) / 10;
    target.totalVotes += 1;
    target.sessionScore = info.rank;
    target.misses = Number(hero.misses ?? target.misses ?? 0);
    target.isFavorite = Boolean(hero.isFavorite ?? target.isFavorite ?? false);
    target.isDropped = Boolean(hero.isDropped ?? target.isDropped ?? false);
    newEntries[key] = info.gainedScore;
  });

  const payload = Array.from(byName.values()).map((item, idx) =>
    toFirebaseCharacter(item, idx + 1)
  );

  if (payload.length === 0) {
    return { ok: false, reason: "empty_payload" };
  }

  const putRes = await fetch(getUrl(CONFIG.charactersPath), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!putRes.ok) {
    throw new Error(`Firebase PUT characters failed: HTTP ${putRes.status}`);
  }

  await saveUserSubmission(voterKey, newEntries);
  const totalRuns = isUpdate ? await fetchTotalRuns() : await incrementTotalRuns();

  return {
    ok: true,
    updated: isUpdate,
    updatedCount: sessionResults.length,
    totalInDb: payload.length,
    totalRuns
  };
}