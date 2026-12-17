// js/services/sessionBackup.js
// Резервное сохранение состояния текущей игровой сессии в localStorage

import { GAME_CONFIG } from "../config.js";

export function saveSessionBackup({ gameSeconds, speedMultiplier, characters }) {
  try {
    const payload = {
      savedAt: Date.now(),
      gameSeconds,
      speedMultiplier,
      favIds: characters.filter((c) => c.isFavorite).map((c) => String(c.id)),
      droppedIds: characters.filter((c) => c.isDropped).map((c) => String(c.id))
    };
    localStorage.setItem(GAME_CONFIG.sessionBackupKey, JSON.stringify(payload));
  } catch (_) {}
}

export function clearSessionBackup() {
  try {
    localStorage.removeItem(GAME_CONFIG.sessionBackupKey);
  } catch (_) {}
}
