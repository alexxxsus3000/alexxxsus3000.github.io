// js/main.js
// Точка входа и оркестратор игрового цикла BubbleQuiz

import { GAME_CONFIG } from "./config.js";
import { BubblePhysics } from "./core/bubblePhysics.js";
import { RatingLogic } from "./core/ratingLogic.js";
import { AudioManager } from "./services/audio.js";
import { exportGlobalTopImage, exportPersonalTopImage } from "./services/exporter.js";
import { loadManifestCharacters } from "./services/manifest.js";
import { clearSessionBackup, saveSessionBackup } from "./services/sessionBackup.js";
import {
  fetchGlobalCharacters,
  fetchTotalRuns,
  fetchUserSubmission,
  saveSessionToGlobalRating
} from "./services/storage.js";
import {
  getVoterKey,
  hapticImpact,
  initTelegramApp,
  setTelegramBackButtonVisible,
  setupTelegramBackButton
} from "./services/telegram.js";
import { BubbleRenderer } from "./ui/bubbleRenderer.js";
import {
  closeRulesModal,
  els,
  formatTime,
  openRulesModal,
  setProgress,
  showScreen
} from "./ui/dom.js";
import {
  renderGlobalError,
  renderGlobalLoading,
  renderGlobalResults,
  renderPersonalResults,
  syncDecisionBar,
  syncResultsFooterButtons
} from "./ui/resultsView.js";

const physics = new BubblePhysics();
const rating = new RatingLogic();
const audio = new AudioManager();

const bubbleMeta = new Map();
const inFlightIds = new Set();

const state = {
  allCharacters: [],
  lastSessionResults: [],
  lastScoredItems: [],
  lastGlobalSorted: [],
  lastTotalRuns: 0,
  spawnTimerId: null,
  clockTimerId: null,
  nextBubbleId: 1,
  isRunning: false,
  isPaused: false,
  gameSeconds: 0,
  speedMultiplier: 1,
  statusMessage: "",
  resultsViewMode: "personal",
  hasSubmittedCurrentSession: false,
  hasPreviousSubmission: false,
  isSubmittingGlobal: false,
  pointerStart: null,
  suppressNextBubbleClick: false
};

const renderer = new BubbleRenderer(els.bubblesLayer, {
  onBubbleClick: handleBubbleClick,
  overlayImage: GAME_CONFIG.overlayBubbleSrc
});

function syncBounds() {
  if (!els.gameContainer) return;
  physics.setBounds(els.gameContainer.clientWidth, els.gameContainer.clientHeight);
}

function navigateToScreen(name) {
  showScreen(name);
  setTelegramBackButtonVisible(name === "results");
  syncBounds();
}

function updateHudStats() {
  const total = state.allCharacters.length;
  const favCount = state.allCharacters.filter((c) => c.isFavorite).length;
  const poolCount = state.allCharacters.filter((c) => !c.isFavorite && !c.isDropped).length;
  if (els.favCount) els.favCount.textContent = String(favCount);
  if (els.poolCount) els.poolCount.textContent = String(poolCount);
  if (els.timer) els.timer.textContent = formatTime(state.gameSeconds);
  if (els.gameProgressFill) {
    const pct = total > 0 ? Math.round(((total - poolCount) / total) * 100) : 0;
    els.gameProgressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }
}

function persistBackupIfRunning() {
  if (!state.isRunning) return;
  saveSessionBackup({
    gameSeconds: state.gameSeconds,
    speedMultiplier: state.speedMultiplier,
    characters: state.allCharacters
  });
}

function getBubbleSize() {
  const w = els.gameContainer?.clientWidth || window.innerWidth || 360;
  if (w <= 480) return Math.round(Math.max(88, Math.min(108, w * 0.23)));
  if (w <= 768) return 106;
  return 124;
}

function focusPlayfieldOnMobile() {
  if (window.innerWidth <= 768 && els.gameContainer) {
    requestAnimationFrame(() => {
      els.gameContainer.scrollIntoView({ behavior: "instant", block: "start" });
    });
  }
}

function stopTimers() {
  if (state.spawnTimerId !== null) {
    clearInterval(state.spawnTimerId);
    state.spawnTimerId = null;
  }
  if (state.clockTimerId !== null) {
    clearInterval(state.clockTimerId);
    state.clockTimerId = null;
  }
}

function startTimers() {
  stopTimers();
  const spawnInterval = Math.max(200, 700 / state.speedMultiplier);
  state.spawnTimerId = window.setInterval(spawnNext, spawnInterval);
  state.clockTimerId = window.setInterval(() => {
    if (!state.isRunning || state.isPaused) return;
    state.gameSeconds += 1;
    if (els.timer) els.timer.textContent = formatTime(state.gameSeconds);
    if (state.gameSeconds % 3 === 0) {
      persistBackupIfRunning();
    }
  }, 1000);
}

function pauseGameplay() {
  if (!state.isRunning || state.isPaused) return;
  state.isPaused = true;
  if (els.pauseBtn) els.pauseBtn.textContent = "▶";
  physics.stop();
  stopTimers();
  audio.pauseBgMusic();
  persistBackupIfRunning();
}

function resumeGameplay() {
  if (!state.isRunning || !state.isPaused) return;
  state.isPaused = false;
  if (els.pauseBtn) els.pauseBtn.textContent = "II";
  audio.playBgMusic();
  startTimers();
  physics.start(handlePhysicsTick);
}

function stopActiveGameplay() {
  state.isRunning = false;
  state.isPaused = false;
  stopTimers();
  audio.stopBgMusic();
  physics.stop();
  els.finishBtn?.classList.remove("is-visible");
}

function resetSessionState() {
  clearSessionBackup();
  for (const c of state.allCharacters) {
    c.isFavorite = false;
    c.isDropped = false;
    c.misses = 0;
    c.sessionScore = 0;
    c.wins = 0;
    c.points = 0;
  }
  state.lastSessionResults = [];
  state.lastScoredItems = [];
  state.resultsViewMode = "personal";
  state.hasSubmittedCurrentSession = false;
  state.isSubmittingGlobal = false;
  state.statusMessage = "";
  syncResultsFooterButtons(state);
  rating.reset();
  physics.clear();
  renderer.clear();
  bubbleMeta.clear();
  inFlightIds.clear();
  state.gameSeconds = 0;
  state.isPaused = false;
  if (els.pauseBtn) els.pauseBtn.textContent = "II";
  updateHudStats();
}

function spawnGroup(chars, groupId = null) {
  const margin = 16;
  const step = 14;
  let maxSpawnX = 100 - margin;
  if (groupId && chars.length > 1) {
    maxSpawnX -= (chars.length - 1) * step;
  }
  if (maxSpawnX <= margin) maxSpawnX = margin + 1;

  let currentX = margin + Math.random() * (maxSpawnX - margin);
  const size = getBubbleSize();

  for (const character of chars) {
    const bubbleId = `b_${state.nextBubbleId++}`;
    inFlightIds.add(String(character.id));
    bubbleMeta.set(bubbleId, {
      character,
      groupId,
      isChain: Boolean(groupId)
    });

    physics.addBubble({
      id: bubbleId,
      xPercent: currentX,
      size,
      groupId,
      y: -150
    });

    currentX += step;
  }
}

function spawnNext() {
  if (!state.isRunning || state.isPaused) return;
  if (physics.bubbles.length >= GAME_CONFIG.maxBubblesOnScreen) return;

  const duel = rating.getNextDuelPair(inFlightIds);
  if (duel) {
    const groupId = `g_${state.nextBubbleId++}`;
    spawnGroup([duel.newbie, duel.pivot], groupId);
    return;
  }

  const pool = state.allCharacters.filter(
    (c) => !c.isFavorite && !c.isDropped && !inFlightIds.has(String(c.id))
  );

  if (pool.length > 0) {
    const picked = pool[Math.floor(Math.random() * pool.length)];
    spawnGroup([picked], null);
  } else if (physics.bubbles.length === 0 && rating.insertionTasks.length === 0) {
    finishSessionAndShowTop();
  }
}

function handlePhysicsTick({ bubbles, escaped }) {
  if (state.isPaused) return;

  let changed = false;
  for (const b of escaped) {
    const meta = bubbleMeta.get(b.id);
    if (!meta) continue;

    inFlightIds.delete(String(meta.character.id));
    if (!meta.isChain && !meta.character.isFavorite) {
      meta.character.misses += 1;
      if (meta.character.misses >= GAME_CONFIG.maxMisses) {
        meta.character.isDropped = true;
      }
    }
    bubbleMeta.delete(b.id);
    changed = true;
  }

  if (changed) updateHudStats();
  renderer.render(bubbles, bubbleMeta);
}

function handleBubbleClick(bubbleId) {
  if (state.suppressNextBubbleClick) {
    state.suppressNextBubbleClick = false;
    return;
  }
  if (!state.isRunning || state.isPaused) return;

  const meta = bubbleMeta.get(bubbleId);
  if (!meta) return;

  const clickedChar = meta.character;
  const clickedCharId = String(clickedChar.id);
  const clickedBubble = physics.bubbles.find((b) => b.id === bubbleId) || null;

  audio.playPopSound();
  renderer.showPopFeedback(clickedBubble, {
    label: clickedChar.name || "",
    isDuel: Boolean(meta.isChain)
  });

  if (!meta.isChain) {
    hapticImpact("light");
    clickedChar.misses = 0;
    rating.registerNewcomer(clickedChar);

    inFlightIds.delete(clickedCharId);
    bubbleMeta.delete(bubbleId);
    physics.removeBubble(bubbleId);
  } else {
    const groupEntries = [];
    for (const [bId, bMeta] of bubbleMeta.entries()) {
      if (bMeta.groupId === meta.groupId) {
        groupEntries.push({ bubbleId: bId, meta: bMeta });
      }
    }

    if (groupEntries.length < 2) return;

    const opponentEntry = groupEntries.find(
      (entry) => String(entry.meta.character.id) !== clickedCharId
    );
    if (!opponentEntry) return;

    hapticImpact("medium");
    rating.resolveDuel(clickedChar, opponentEntry.meta.character);

    for (const entry of groupEntries) {
      inFlightIds.delete(String(entry.meta.character.id));
      bubbleMeta.delete(entry.bubbleId);
      physics.removeBubble(entry.bubbleId);
    }
  }

  updateHudStats();
  renderer.render(physics.bubbles, bubbleMeta);
}

function startGame() {
  resetSessionState();
  syncBounds();
  physics.setSpeedMultiplier(state.speedMultiplier);

  state.isRunning = true;
  els.startOverlay?.classList.add("is-hidden");
  els.finishBtn?.classList.add("is-visible");
  navigateToScreen("game");
  focusPlayfieldOnMobile();

  audio.playBgMusic();
  spawnNext();
  startTimers();
  physics.start(handlePhysicsTick);
  persistBackupIfRunning();
}

function showPersonalResultsView(list = state.lastSessionResults) {
  state.resultsViewMode = "personal";
  syncResultsFooterButtons(state);
  renderPersonalResults(list, state);
}

async function finishSessionAndShowTop() {
  clearSessionBackup();
  stopActiveGameplay();

  const sessionList = rating.buildSessionResults();
  const scoredItems = rating.calculatePointsForList(sessionList);

  state.lastSessionResults = sessionList;
  state.lastScoredItems = scoredItems;
  state.hasSubmittedCurrentSession = false;
  state.isSubmittingGlobal = false;

  const voterKey = getVoterKey();
  if (voterKey && sessionList.length > 0) {
    const prev = await fetchUserSubmission(voterKey).catch(() => null);
    state.hasPreviousSubmission = Boolean(prev?.entries);
  }

  state.statusMessage =
    sessionList.length > 0
      ? state.hasPreviousSubmission
        ? "Ваш ТОП уже есть в общем рейтинге. Вы можете обновить его или начать заново (прошлые данные сессии сотрутся)."
        : "Сессия завершена. Вы можете отправить этот ТОП в общий рейтинг или начать заново."
      : "";

  showPersonalResultsView(state.lastSessionResults);
  navigateToScreen("results");
}

async function openGlobalLeaderboard() {
  state.resultsViewMode = "global";
  syncResultsFooterButtons(state);
  renderGlobalLoading(state.gameSeconds);
  navigateToScreen("results");

  try {
    const [globalChars, totalRuns] = await Promise.all([
      fetchGlobalCharacters(),
      fetchTotalRuns()
    ]);

    const sorted = [...globalChars].sort((a, b) => {
      if (b.globalScore !== a.globalScore) return b.globalScore - a.globalScore;
      return b.totalVotes - a.totalVotes;
    });

    state.lastGlobalSorted = sorted;
    state.lastTotalRuns = totalRuns;
    renderGlobalResults(sorted, totalRuns, state.allCharacters);
  } catch (err) {
    console.error("[Leaderboard]", err);
    renderGlobalError();
  }
}

async function handleSendCurrentTopToGlobal() {
  if (state.hasSubmittedCurrentSession || state.isSubmittingGlobal) return;
  if (!state.lastSessionResults || state.lastSessionResults.length === 0) {
    state.statusMessage = "Список пуст — отправлять нечего.";
    showPersonalResultsView(state.lastSessionResults);
    return;
  }

  state.isSubmittingGlobal = true;
  syncDecisionBar(state);

  try {
    const syncRes = await saveSessionToGlobalRating(
      state.lastSessionResults,
      state.lastScoredItems,
      state.allCharacters,
      getVoterKey()
    );
    if (syncRes.ok) {
      state.hasSubmittedCurrentSession = true;
      state.hasPreviousSubmission = true;
      state.statusMessage = syncRes.updated
        ? "Ваш ТОП в общем рейтинге обновлён (предыдущий голос заменён)!"
        : "ТОП отправлен в общий рейтинг!";
    } else {
      state.statusMessage = "Не удалось отправить пустой список.";
    }
  } catch (err) {
    console.error("[SaveGlobal]", err);
    state.statusMessage =
      "Ошибка при отправке в общий рейтинг. Попробуйте ещё раз или оставьте только личный ТОП.";
  } finally {
    state.isSubmittingGlobal = false;
    showPersonalResultsView(state.lastSessionResults);
  }
}

function handleKeepLocalOnly() {
  state.hasSubmittedCurrentSession = true;
  state.statusMessage = "Отправка в общий рейтинг отменена — сохранён только личный ТОП.";
  showPersonalResultsView(state.lastSessionResults);
}

function openPosterModal({ dataUrl, fileName }) {
  if (!els.posterBackdrop || !els.posterImg) return;
  els.posterImg.src = dataUrl;
  if (els.posterDownloadBtn) {
    els.posterDownloadBtn.href = dataUrl;
    els.posterDownloadBtn.download = fileName || "BubbleQuiz-Top.png";
  }
  els.posterBackdrop.classList.add("is-open");
}

function closePosterModal() {
  els.posterBackdrop?.classList.remove("is-open");
}

function closeFinishConfirmModal() {
  els.finishConfirmBackdrop?.classList.remove("is-open");
}

function requestFinishGame() {
  const remainingPool = state.allCharacters.filter((c) => !c.isFavorite && !c.isDropped).length;
  const pendingDuels = rating.insertionTasks.length;

  if (remainingPool === 0 && pendingDuels === 0) {
    finishSessionAndShowTop();
    return;
  }

  pauseGameplay();
  const parts = [];
  if (remainingPool > 0) {
    parts.push(`Осталось персонажей в пуле: ${remainingPool}`);
  }
  if (pendingDuels > 0) {
    parts.push(`Незавершённых дуэлей: ${pendingDuels}`);
  }

  if (els.finishConfirmText) {
    els.finishConfirmText.textContent = `${parts.join(". ")}. Вы уверены, что хотите завершить игру сейчас?`;
  }
  els.finishConfirmBackdrop?.classList.add("is-open");
}

async function handleSavePersonalHtml() {
  const sourceList =
    state.lastSessionResults.length > 0 ? state.lastSessionResults : rating.rankedList;

  if (!sourceList || sourceList.length === 0) {
    state.statusMessage = "Нет данных для сохранения личного ТОПа.";
    showPersonalResultsView([]);
    return;
  }

  try {
    const res = await exportPersonalTopImage(sourceList, state.gameSeconds, state.allCharacters);
    openPosterModal(res);
  } catch (err) {
    console.error("[ExportPNG]", err);
    state.statusMessage = "Не удалось создать картинку ТОПа в этом браузере.";
    showPersonalResultsView(state.lastSessionResults);
  }
}

async function handleSaveGlobalHtml() {
  let list = state.lastGlobalSorted;
  let runs = state.lastTotalRuns;

  if (!list || list.length === 0) {
    const [globalChars, totalRuns] = await Promise.all([
      fetchGlobalCharacters(),
      fetchTotalRuns()
    ]);
    list = [...globalChars].sort((a, b) => {
      if (b.globalScore !== a.globalScore) return b.globalScore - a.globalScore;
      return b.totalVotes - a.totalVotes;
    });
    runs = totalRuns;
  }

  if (!list || list.length === 0) {
    state.statusMessage = "Глобальный рейтинг пока пуст.";
    await openGlobalLeaderboard();
    return;
  }

  try {
    const res = await exportGlobalTopImage(list, runs, state.allCharacters);
    openPosterModal(res);
  } catch (err) {
    console.error("[ExportPNG]", err);
    state.statusMessage = "Не удалось создать картинку глобального ТОПа в этом браузере.";
    showPersonalResultsView(state.lastSessionResults);
  }
}

function returnToGameMenu() {
  if (state.isRunning) {
    navigateToScreen("game");
    resumeGameplay();
    return;
  }
  audio.stopBgMusic();
  resetSessionState();
  els.startOverlay?.classList.remove("is-hidden");
  els.finishBtn?.classList.remove("is-visible");
  navigateToScreen("game");
}

function bindSwipeGuard() {
  if (!els.bubblesLayer) return;

  els.bubblesLayer.addEventListener(
    "pointerdown",
    (e) => {
      state.pointerStart = { x: e.clientX, y: e.clientY };
      state.suppressNextBubbleClick = false;
    },
    { passive: true }
  );

  els.bubblesLayer.addEventListener(
    "pointermove",
    (e) => {
      if (!state.pointerStart) return;
      const dist = Math.hypot(e.clientX - state.pointerStart.x, e.clientY - state.pointerStart.y);
      if (dist > GAME_CONFIG.swipeCancelThresholdPx) {
        state.suppressNextBubbleClick = true;
      }
    },
    { passive: true }
  );

  els.bubblesLayer.addEventListener(
    "pointerup",
    () => {
      state.pointerStart = null;
      window.setTimeout(() => {
        state.suppressNextBubbleClick = false;
      }, 0);
    },
    { passive: true }
  );
}

function bindEvents() {
  bindSwipeGuard();

  window.addEventListener("resize", () => {
    syncBounds();
    window.setTimeout(syncBounds, 150);
  });

  els.hudHowtoBtn?.addEventListener("click", openRulesModal);
  els.menuRulesBtn?.addEventListener("click", openRulesModal);
  els.closeRulesBtn?.addEventListener("click", closeRulesModal);
  els.rulesBackdrop?.addEventListener("click", (event) => {
    if (event.target === els.rulesBackdrop) closeRulesModal();
  });

  els.chooseGenshinBtn?.addEventListener("click", async () => {
    audio.preloadPopSound();
    stopActiveGameplay();
    resetSessionState();
    navigateToScreen("loading");
    state.allCharacters = await loadManifestCharacters(setProgress);
    updateHudStats();
    els.startOverlay?.classList.remove("is-hidden");
    navigateToScreen("game");
  });

  els.startGameBtn?.addEventListener("click", startGame);
  els.finishBtn?.addEventListener("click", requestFinishGame);

  els.confirmFinishBtn?.addEventListener("click", () => {
    closeFinishConfirmModal();
    finishSessionAndShowTop();
  });
  els.cancelFinishBtn?.addEventListener("click", () => {
    closeFinishConfirmModal();
    resumeGameplay();
  });
  els.finishConfirmBackdrop?.addEventListener("click", (event) => {
    if (event.target === els.finishConfirmBackdrop) {
      closeFinishConfirmModal();
      resumeGameplay();
    }
  });

  els.closePosterBtn?.addEventListener("click", closePosterModal);
  els.posterBackdrop?.addEventListener("click", (event) => {
    if (event.target === els.posterBackdrop) closePosterModal();
  });

  els.speedBtn?.addEventListener("click", () => {
    const steps = GAME_CONFIG.speedSteps;
    const curIdx = steps.indexOf(state.speedMultiplier);
    state.speedMultiplier = steps[(curIdx + 1) % steps.length];
    els.speedBtn.textContent = `${state.speedMultiplier}x`;
    physics.setSpeedMultiplier(state.speedMultiplier);
    if (state.isRunning && !state.isPaused) {
      startTimers();
    }
  });

  els.pauseBtn?.addEventListener("click", () => {
    if (!state.isRunning) return;
    if (state.isPaused) {
      resumeGameplay();
    } else {
      pauseGameplay();
    }
  });

  els.resetBtn?.addEventListener("click", () => {
    stopActiveGameplay();
    resetSessionState();
    els.startOverlay?.classList.remove("is-hidden");
  });

  els.hudRatingBtn?.addEventListener("click", async () => {
    if (state.isRunning) {
      pauseGameplay();
    }
    await openGlobalLeaderboard();
  });

  els.sendGlobalBtn?.addEventListener("click", handleSendCurrentTopToGlobal);
  els.keepLocalOnlyBtn?.addEventListener("click", handleKeepLocalOnly);
  els.restartSessionBtn?.addEventListener("click", startGame);
  els.globalRatingBtn?.addEventListener("click", openGlobalLeaderboard);
  els.myTopTabBtn?.addEventListener("click", () => showPersonalResultsView());
  els.savePersonalHtmlBtn?.addEventListener("click", handleSavePersonalHtml);
  els.saveGlobalHtmlBtn?.addEventListener("click", handleSaveGlobalHtml);

  els.backMenuBtn?.addEventListener("click", returnToGameMenu);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) return;
    persistBackupIfRunning();
    if (state.isRunning && !state.isPaused) {
      state.isPaused = true;
      if (els.pauseBtn) els.pauseBtn.textContent = "▶";
      physics.stop();
      stopTimers();
    }
    audio.pauseBgMusic();
  });

  const handleExit = () => {
    persistBackupIfRunning();
    audio.stopBgMusic();
  };
  window.addEventListener("pagehide", handleExit);
  window.addEventListener("beforeunload", handleExit);

  window.addEventListener("error", (event) => {
    console.error("[RuntimeError]", event.error || event.message);
    persistBackupIfRunning();
  });

  window.addEventListener("unhandledrejection", (event) => {
    console.error("[PromiseError]", event.reason);
    persistBackupIfRunning();
  });
}

initTelegramApp();
setupTelegramBackButton(returnToGameMenu);
bindEvents();
