// js/ui/dom.js
// Ссылки на DOM-элементы и общие вспомогательные функции интерфейса

export const screens = {
  fandom: document.getElementById("screen-fandom"),
  loading: document.getElementById("screen-loading"),
  game: document.getElementById("screen-game"),
  results: document.getElementById("screen-results")
};

export const els = {
  chooseGenshinBtn: document.getElementById("btn-choose-genshin"),
  loadingText: document.getElementById("loading-text"),
  loadingBar: document.getElementById("loading-bar"),

  startOverlay: document.getElementById("start-overlay"),
  startGameBtn: document.getElementById("btn-start-game"),
  menuRulesBtn: document.getElementById("btn-menu-rules"),
  finishBtn: document.getElementById("btn-finish-game"),
  gameContainer: document.getElementById("game-container"),
  bubblesLayer: document.getElementById("bubbles-layer"),

  hudRatingBtn: document.getElementById("btn-hud-rating"),
  hudHowtoBtn: document.getElementById("btn-hud-howto"),
  favCount: document.getElementById("hud-fav-count"),
  poolCount: document.getElementById("hud-pool-count"),
  gameProgressFill: document.getElementById("game-progress-fill"),
  timer: document.getElementById("hud-timer"),
  speedBtn: document.getElementById("btn-hud-speed"),
  pauseBtn: document.getElementById("btn-hud-pause"),
  resetBtn: document.getElementById("btn-hud-reset"),

  rulesBackdrop: document.getElementById("rules-modal-backdrop"),
  closeRulesBtn: document.getElementById("btn-close-rules"),

  finishConfirmBackdrop: document.getElementById("finish-confirm-backdrop"),
  finishConfirmText: document.getElementById("finish-confirm-text"),
  confirmFinishBtn: document.getElementById("btn-confirm-finish"),
  cancelFinishBtn: document.getElementById("btn-cancel-finish"),

  posterBackdrop: document.getElementById("poster-modal-backdrop"),
  posterImg: document.getElementById("poster-preview-img"),
  posterDownloadBtn: document.getElementById("btn-poster-download"),
  closePosterBtn: document.getElementById("btn-close-poster"),

  resultsTitle: document.getElementById("results-title"),
  resultsBody: document.getElementById("results-body"),
  resultsTime: document.getElementById("results-time-value"),
  decisionBar: document.getElementById("results-decision-bar"),
  decisionText: document.getElementById("results-decision-text"),
  sendGlobalBtn: document.getElementById("btn-send-global"),
  keepLocalOnlyBtn: document.getElementById("btn-keep-local-only"),
  restartSessionBtn: document.getElementById("btn-restart-session"),

  savePersonalHtmlBtn: document.getElementById("btn-save-personal-html"),
  saveGlobalHtmlBtn: document.getElementById("btn-save-global-html"),
  myTopTabBtn: document.getElementById("btn-my-top"),
  globalRatingBtn: document.getElementById("btn-global-rating"),
  backMenuBtn: document.getElementById("btn-back-menu")
};

export function escapeHtml(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function formatTime(totalSeconds) {
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const secs = String(totalSeconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export function showScreen(name) {
  Object.values(screens).forEach((el) => el?.classList.remove("is-active"));
  screens[name]?.classList.add("is-active");
}

export function setProgress(percent) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  if (els.loadingBar) els.loadingBar.style.width = `${clamped}%`;
  if (els.loadingText) els.loadingText.textContent = `Надуваем пузыри... ${clamped}%`;
}

export function openRulesModal() {
  els.rulesBackdrop?.classList.add("is-open");
}

export function closeRulesModal() {
  els.rulesBackdrop?.classList.remove("is-open");
}

export function applySpriteToElement(el, sprite) {
  const xPct = sprite.cols > 1 ? (sprite.col / (sprite.cols - 1)) * 100 : 0;
  const yPct = sprite.rows > 1 ? (sprite.row / (sprite.rows - 1)) * 100 : 0;
  el.style.backgroundImage = `url("${sprite.atlas}")`;
  el.style.backgroundSize = `${sprite.cols * 100}% ${sprite.rows * 100}%`;
  el.style.backgroundPosition = `${xPct}% ${yPct}%`;
}

export function createAvatarElement(imgSrc, sprite = null) {
  if (sprite && sprite.atlas) {
    const span = document.createElement("span");
    span.className = "results-avatar results-avatar--sprite";
    applySpriteToElement(span, sprite);
    return span;
  }

  if (imgSrc) {
    const img = document.createElement("img");
    img.className = "results-avatar";
    img.src = imgSrc;
    img.alt = "";
    return img;
  }

  const empty = document.createElement("span");
  empty.className = "results-avatar";
  return empty;
}
