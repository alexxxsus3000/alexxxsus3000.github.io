// js/services/manifest.js
// Загрузка манифеста персонажей, нормализация данных и предзагрузка атласов/изображений

import { CONFIG, GAME_CONFIG } from "../config.js";

const FALLBACK_CHARACTERS = [
  { id: 1, name: "Furina" },
  { id: 2, name: "Noelle" },
  { id: 3, name: "Arlecchino" },
  { id: 4, name: "Zhongli" },
  { id: 5, name: "Nahida" },
  { id: 6, name: "Yae Miko" }
];

export function normalizeCharacters(rawChars) {
  return rawChars.map((c, idx) => {
    const rawSprite = c.sprite || c.atlas || null;
    const sprite =
      rawSprite && (rawSprite.atlas || rawSprite.url)
        ? {
            atlas: rawSprite.atlas || rawSprite.url,
            cols: Number(rawSprite.cols) || 6,
            rows: Number(rawSprite.rows) || 6,
            col: Number(rawSprite.col) || 0,
            row: Number(rawSprite.row) || 0
          }
        : null;

    return {
      id: c.id ?? idx + 1,
      name: c.name || `Hero #${idx + 1}`,
      image: c.image || "",
      bubbleImage: c.bubbleImage || c.image || "",
      sprite,
      isFavorite: false,
      isDropped: false,
      misses: 0,
      wins: 0,
      points: 0,
      sessionScore: 0
    };
  });
}

function preloadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = resolve;
    img.onerror = resolve;
    img.src = url;
  });
}

export async function loadManifestCharacters(onProgress = () => {}) {
  onProgress(5);
  const manifestUrl = CONFIG?.manifestPath || "data/characters.json";

  try {
    const res = await fetch(manifestUrl, { cache: "no-store" });
    if (!res.ok) throw new Error(`Manifest HTTP ${res.status}`);

    const data = await res.json();
    const rawChars = Array.isArray(data.characters) ? data.characters : [];
    const characters = normalizeCharacters(rawChars);

    const atlasSet = new Set();
    if (Array.isArray(data.atlases)) {
      for (const a of data.atlases) {
        if (a) atlasSet.add(a);
      }
    }
    for (const c of characters) {
      if (c.sprite?.atlas) {
        atlasSet.add(c.sprite.atlas);
      }
    }

    const urls =
      atlasSet.size > 0
        ? [GAME_CONFIG.overlayBubbleSrc, ...atlasSet]
        : [
            GAME_CONFIG.overlayBubbleSrc,
            ...characters.map((c) => c.bubbleImage).filter(Boolean)
          ];

    if (urls.length === 0) {
      onProgress(100);
      return characters;
    }

    let done = 0;
    const batchSize = 6;

    for (let i = 0; i < urls.length; i += batchSize) {
      const batch = urls.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (url) => {
          await preloadImage(url);
          done += 1;
          onProgress((done / urls.length) * 100);
        })
      );
    }

    onProgress(100);
    return characters;
  } catch (_) {
    const fallback = normalizeCharacters(FALLBACK_CHARACTERS);
    for (let p = 20; p <= 100; p += 20) {
      onProgress(p);
      await new Promise((r) => setTimeout(r, 50));
    }
    return fallback;
  }
}
