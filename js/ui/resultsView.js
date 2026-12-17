// js/ui/resultsView.js
// Отрисовка личного и глобального рейтингов, панели отправки и кнопок футера

import { CONFIG } from "../config.js";
import { createAvatarElement, els, formatTime } from "./dom.js";

function resolveAvatarFromGlobal(imageUrl) {
  const file = String(imageUrl || "").trim();
  if (!file) return "";
  if (file.includes("/")) return file;
  const folder = String(CONFIG.imagesFolder || "assets/images/splashGenshin/webp").replace(
    /\/+$/,
    ""
  );
  return `${folder}/${file}`;
}

function formatMedal(rank) {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `#${rank}`;
}

function createPlaceholder(text, compact = false) {
  const p = document.createElement("p");
  p.className = compact ? "results-placeholder results-placeholder--compact" : "results-placeholder";
  p.textContent = text;
  return p;
}

export function syncDecisionBar({
  resultsViewMode,
  lastSessionResults,
  hasSubmittedCurrentSession,
  hasPreviousSubmission,
  isSubmittingGlobal
}) {
  if (!els.decisionBar) return;

  const canShowDecision =
    resultsViewMode === "personal" &&
    Array.isArray(lastSessionResults) &&
    lastSessionResults.length > 0 &&
    !hasSubmittedCurrentSession;

  els.decisionBar.style.display = canShowDecision ? "flex" : "none";

  if (els.sendGlobalBtn) {
    els.sendGlobalBtn.disabled = isSubmittingGlobal;
    if (isSubmittingGlobal) {
      els.sendGlobalBtn.textContent = "Отправка...";
    } else {
      els.sendGlobalBtn.textContent = hasPreviousSubmission
        ? "Обновить мой ТОП"
        : "Отправить в общий рейтинг";
    }
  }
  if (els.keepLocalOnlyBtn) {
    els.keepLocalOnlyBtn.disabled = isSubmittingGlobal;
  }
  if (els.restartSessionBtn) {
    els.restartSessionBtn.disabled = isSubmittingGlobal;
  }
  if (els.decisionText && !isSubmittingGlobal) {
    els.decisionText.textContent = hasPreviousSubmission
      ? "Вы уже отправляли ТОП ранее. Повторная отправка или новая игра перезапишет прошлые данные."
      : "Отправить этот ТОП в общий рейтинг?";
  }
}

export function syncResultsFooterButtons(state) {
  const isGlobal = state.resultsViewMode === "global";

  if (els.savePersonalHtmlBtn) {
    els.savePersonalHtmlBtn.style.display = isGlobal ? "none" : "inline-flex";
  }
  if (els.saveGlobalHtmlBtn) {
    els.saveGlobalHtmlBtn.style.display = isGlobal ? "inline-flex" : "none";
  }
  if (els.myTopTabBtn) {
    const hasPersonal = Array.isArray(state.lastSessionResults) && state.lastSessionResults.length > 0;
    els.myTopTabBtn.style.display = isGlobal && hasPersonal ? "inline-flex" : "none";
  }
  if (els.backMenuBtn) {
    els.backMenuBtn.textContent = state.isRunning ? "← К игре" : "В меню";
  }
  if (els.globalRatingBtn) {
    els.globalRatingBtn.textContent = isGlobal ? "Обновить" : "Глобальный рейтинг";
  }
  if (els.resultsTitle) {
    els.resultsTitle.textContent = isGlobal ? "🌐 Глобальный Рейтинг" : "🏆 Ваш Рейтинг";
  }

  syncDecisionBar(state);
}

export function renderPersonalResults(list, { gameSeconds, statusMessage }) {
  if (els.resultsTime) els.resultsTime.textContent = formatTime(gameSeconds);
  if (!els.resultsBody) return;

  els.resultsBody.replaceChildren();

  if (statusMessage) {
    els.resultsBody.appendChild(createPlaceholder(statusMessage, true));
  }

  if (!list || list.length === 0) {
    els.resultsBody.appendChild(
      createPlaceholder("Список пуст. Нажмите на пузыри персонажей во время игры.")
    );
    return;
  }

  const table = document.createElement("table");
  table.className = "results-table";

  const thead = document.createElement("thead");
  thead.innerHTML =
    '<tr><th style="width: 60px;">#</th><th>Персонаж</th><th style="width: 90px;">Ранг</th></tr>';
  table.appendChild(thead);

  const tbody = document.createElement("tbody");

  list.forEach((c, idx) => {
    const rank = c.sessionScore || idx + 1;
    const imgSrc = c.bubbleImage || c.image || "";

    const tr = document.createElement("tr");

    const tdRank = document.createElement("td");
    const strongRank = document.createElement("strong");
    strongRank.textContent = formatMedal(rank);
    tdRank.appendChild(strongRank);

    const tdChar = document.createElement("td");
    const charWrap = document.createElement("div");
    charWrap.className = "results-char";
    charWrap.appendChild(createAvatarElement(imgSrc, c.sprite || null));

    const nameSpan = document.createElement("span");
    nameSpan.textContent = c.name || "";
    charWrap.appendChild(nameSpan);
    tdChar.appendChild(charWrap);

    const tdBadge = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "rank-badge";
    badge.textContent = `#${rank}`;
    tdBadge.appendChild(badge);

    tr.append(tdRank, tdChar, tdBadge);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  els.resultsBody.appendChild(table);
}

export function renderGlobalLoading(gameSeconds) {
  if (els.resultsTime) els.resultsTime.textContent = formatTime(gameSeconds);
  if (!els.resultsBody) return;
  els.resultsBody.replaceChildren(createPlaceholder("Загрузка глобального рейтинга..."));
}

export function renderGlobalError() {
  if (!els.resultsBody) return;
  els.resultsBody.replaceChildren(createPlaceholder("Не удалось загрузить глобальный рейтинг."));
}

export function renderGlobalResults(sorted, totalRuns, allCharacters) {
  if (!els.resultsBody) return;
  els.resultsBody.replaceChildren();

  const summaryP = document.createElement("p");
  summaryP.className = "results-placeholder results-placeholder--compact";
  summaryP.innerHTML = `Участников: <strong>${Number(totalRuns) || 0}</strong> • Персонажей: <strong>${sorted.length}</strong>`;
  els.resultsBody.appendChild(summaryP);

  const localByName = new Map(
    allCharacters.map((c) => [String(c.name || "").trim().toLowerCase(), c])
  );

  const table = document.createElement("table");
  table.className = "results-table";

  const thead = document.createElement("thead");
  thead.innerHTML =
    '<tr><th style="width: 68px;">Место</th><th>Персонаж</th><th style="width: 100px;">Очки</th><th style="width: 90px;">Голоса</th></tr>';
  table.appendChild(thead);

  const tbody = document.createElement("tbody");

  sorted.forEach((c, idx) => {
    const rank = idx + 1;
    const imgSrc = resolveAvatarFromGlobal(c.imageUrl);
    const localMatch = localByName.get(String(c.name || "").trim().toLowerCase());

    const tr = document.createElement("tr");

    const tdPlace = document.createElement("td");
    const strongPlace = document.createElement("strong");
    strongPlace.textContent = formatMedal(rank);
    tdPlace.appendChild(strongPlace);

    const tdChar = document.createElement("td");
    const charWrap = document.createElement("div");
    charWrap.className = "results-char";
    charWrap.appendChild(createAvatarElement(imgSrc, localMatch?.sprite || null));

    const nameSpan = document.createElement("span");
    nameSpan.textContent = c.name || "";
    charWrap.appendChild(nameSpan);
    tdChar.appendChild(charWrap);

    const tdScore = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = "points-pill";
    pill.textContent = Number(c.globalScore || 0).toFixed(1);
    tdScore.appendChild(pill);

    const tdVotes = document.createElement("td");
    tdVotes.textContent = String(Number(c.totalVotes || 0));

    tr.append(tdPlace, tdChar, tdScore, tdVotes);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  els.resultsBody.appendChild(table);
}
