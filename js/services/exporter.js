// js/services/exporter.js
// Генерация и скачивание автономного HTML-файла с личным или глобальным рейтингом

import { escapeHtml, formatTime } from "../ui/dom.js";
import { isTelegramMiniApp } from "./telegram.js";

async function downloadHtmlFile(htmlContent, fileName, shareTitle = "BubbleQuiz") {
  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });

  // В Telegram WebView <a download="blob:..."> часто блокируется — пробуем Web Share API с файлом
  if (isTelegramMiniApp() && typeof navigator.share === "function") {
    try {
      const file = new File([blob], fileName, { type: "text/html;charset=utf-8" });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: shareTitle,
          files: [file]
        });
        return { method: "share" };
      }
    } catch (err) {
      if (err?.name === "AbortError") {
        return { method: "cancelled" };
      }
    }
  }

  // Стандартное скачивание для браузеров
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    if (!isTelegramMiniApp()) {
      return { method: "download" };
    }
  } catch (_) {}

  // Запасной вариант для WebView: копирование HTML в буфер обмена
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(htmlContent);
    return { method: "clipboard" };
  }

  throw new Error("Download and clipboard are not supported in this WebView");
}

function buildStandaloneTopHtml({ pageTitle, heading, metaLine, columns, rows }) {
  const thHtml = columns.map((col) => `<th>${escapeHtml(col)}</th>`).join("");
  const trHtml = rows
    .map(
      (cells) =>
        "<tr>" +
        cells
          .map((cell, i) => `<td class="${i === 0 ? "rank-col" : ""}">${cell}</td>`)
          .join("") +
        "</tr>"
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(pageTitle)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 16px;
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      background: linear-gradient(145deg, #171f2e 0%, #27263c 100%);
      color: #e6edf7;
      min-height: 100vh;
    }
    .card {
      max-width: 760px;
      margin: 0 auto;
      background: #1e283c;
      border: 1.5px solid rgba(148, 173, 212, 0.24);
      border-radius: 24px;
      overflow: hidden;
      box-shadow: 0 16px 36px rgba(7, 11, 20, 0.45);
    }
    .header {
      padding: 24px;
      background: #25324b;
      border-bottom: 1px solid rgba(148, 173, 212, 0.2);
      text-align: center;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 1.75rem;
    }
    .meta {
      color: #9eb0ca;
      font-size: 0.95rem;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th, td {
      padding: 12px 16px;
      border-bottom: 1px solid rgba(148, 173, 212, 0.14);
      text-align: left;
    }
    th {
      color: #9eb0ca;
      font-size: 0.85rem;
      background: rgba(20, 28, 44, 0.55);
    }
    tr:last-child td {
      border-bottom: none;
    }
    .rank-col {
      font-weight: 800;
      width: 76px;
    }
    .name-cell {
      font-weight: 700;
      font-size: 1rem;
    }
    .badge {
      display: inline-block;
      padding: 4px 12px;
      border-radius: 999px;
      background: rgba(88, 139, 240, 0.22);
      color: #a9c6ff;
      font-weight: 800;
      font-size: 0.88rem;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h1>${escapeHtml(heading)}</h1>
      <div class="meta">${escapeHtml(metaLine)}</div>
    </div>
    <table>
      <thead><tr>${thHtml}</tr></thead>
      <tbody>${trHtml}</tbody>
    </table>
  </div>
</body>
</html>`;
}

export async function exportPersonalTopHtml(list, gameSeconds) {
  const rows = list.map((c, idx) => {
    const rank = c.sessionScore || idx + 1;
    const medal = rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : `#${rank}`;
    return [
      escapeHtml(medal),
      `<span class="name-cell">${escapeHtml(c.name)}</span>`,
      `<span class="badge">#${rank}</span>`
    ];
  });

  const html = buildStandaloneTopHtml({
    pageTitle: "BubbleQuiz — Мой ТОП",
    heading: "🏆 BubbleQuiz — Ваш Рейтинг",
    metaLine: `Время прохождения: ${formatTime(gameSeconds)} • Персонажей: ${rows.length}`,
    columns: ["#", "Персонаж", "Ранг"],
    rows
  });

  return downloadHtmlFile(html, "BubbleQuiz-My-Top.html", "BubbleQuiz — Мой ТОП");
}

export async function exportGlobalTopHtml(list, totalRuns) {
  const rows = list.map((c, idx) => {
    const rank = idx + 1;
    const medal = rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : `#${rank}`;
    return [
      escapeHtml(medal),
      `<span class="name-cell">${escapeHtml(c.name)}</span>`,
      `<span class="badge">${Number(c.globalScore || 0).toFixed(1)}</span>`,
      escapeHtml(String(Number(c.totalVotes || 0)))
    ];
  });

  const html = buildStandaloneTopHtml({
    pageTitle: "BubbleQuiz — Глобальный Рейтинг",
    heading: "🌐 BubbleQuiz — Глобальный Рейтинг",
    metaLine: `Всего участников: ${Number(totalRuns) || 0} • Персонажей: ${rows.length}`,
    columns: ["Место", "Персонаж", "Очки", "Голоса"],
    rows
  });

  return downloadHtmlFile(html, "BubbleQuiz-Global-Top.html", "BubbleQuiz — Глобальный Рейтинг");
}
