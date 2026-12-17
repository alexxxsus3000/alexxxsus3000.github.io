// js/services/exporter.js
// Генерация красивого PNG-постера с пьедесталом ТОП-3 и списком до 30 мест

import { CONFIG } from "../config.js";
import { formatTime } from "../ui/dom.js";
import { isTelegramMiniApp } from "./telegram.js";

const imageCache = new Map();

function loadImageCached(src) {
  if (!src) return Promise.resolve(null);
  if (imageCache.has(src)) return imageCache.get(src);

  const promise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

  imageCache.set(src, promise);
  return promise;
}

function resolveImageUrl(item) {
  if (item?.bubbleImage) return item.bubbleImage;
  if (item?.image) return item.image;
  const file = String(item?.imageUrl || "").trim();
  if (!file) return "";
  if (file.includes("/")) return file;
  const folder = String(CONFIG.imagesFolder || "assets/images/splashGenshin/webp").replace(
    /\/+$/,
    ""
  );
  return `${folder}/${file}`;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function drawCircularAvatar(ctx, img, sprite, cx, cy, radius, borderColor, borderWidth = 3) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = "#233048";
  ctx.fill();
  ctx.clip();

  if (img) {
    if (sprite && sprite.atlas && sprite.cols > 0 && sprite.rows > 0) {
      const cellW = img.naturalWidth / sprite.cols;
      const cellH = img.naturalHeight / sprite.rows;
      const sx = sprite.col * cellW;
      const sy = sprite.row * cellH;
      ctx.drawImage(img, sx, sy, cellW, cellH, cx - radius, cy - radius, radius * 2, radius * 2);
    } else {
      const size = Math.min(img.naturalWidth, img.naturalHeight);
      const sx = (img.naturalWidth - size) / 2;
      const sy = (img.naturalHeight - size) / 2;
      ctx.drawImage(img, sx, sy, size, size, cx - radius, cy - radius, radius * 2, radius * 2);
    }
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.lineWidth = borderWidth;
  ctx.strokeStyle = borderColor;
  ctx.stroke();
  ctx.restore();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || "");
  if (ctx.measureText(str).width <= maxWidth) return str;
  let trimmed = str;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

async function renderPosterCanvas({ title, subtitle, items, isGlobal, localCharacters = [] }) {
  const topItems = items.slice(0, 30);
  const restItems = topItems.slice(3);
  const rowsCount = Math.ceil(restItems.length / 2);

  const width = 900;
  const headerH = 130;
  const podiumH = topItems.length > 0 ? 270 : 40;
  const rowH = 58;
  const listPaddingTop = restItems.length > 0 ? 20 : 0;
  const footerH = 56;
  const height = headerH + podiumH + listPaddingTop + rowsCount * rowH + footerH;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // Фон
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, "#171f2e");
  bgGrad.addColorStop(0.55, "#1f283b");
  bgGrad.addColorStop(1, "#27263c");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Декоративные пузыри на фоне
  const decoBubbles = [
    { x: 110, y: 140, r: 95, a: 0.06 },
    { x: 800, y: 190, r: 120, a: 0.05 },
    { x: 760, y: height - 140, r: 105, a: 0.05 }
  ];
  for (const b of decoBubbles) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(127, 167, 247, ${b.a})`;
    ctx.fill();
  }

  // Шапка
  ctx.textAlign = "center";
  ctx.fillStyle = "#eef3fb";
  ctx.font = '800 40px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(title, width / 2, 64);

  ctx.fillStyle = "#9eb0ca";
  ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(subtitle, width / 2, 102);

  // Предзагрузка картинок для топ-30
  const localByName = new Map(
    localCharacters.map((c) => [String(c.name || "").trim().toLowerCase(), c])
  );

  const resolvedAssets = await Promise.all(
    topItems.map(async (item) => {
      const localMatch = localByName.get(String(item.name || "").trim().toLowerCase());
      const sprite = item.sprite || localMatch?.sprite || null;
      const src = sprite?.atlas || resolveImageUrl(item);
      const img = await loadImageCached(src);
      return { item, sprite, img };
    })
  );

  // Пьедестал ТОП-3
  if (resolvedAssets.length > 0) {
    const podiumSlots = [
      { idx: 1, x: width / 2 - 235, y: 275, r: 58, color: "#cbd5e1", medal: "🥈 #2" },
      { idx: 0, x: width / 2, y: 245, r: 74, color: "#e5b346", medal: "🥇 #1" },
      { idx: 2, x: width / 2 + 235, y: 285, r: 54, color: "#d97706", medal: "🥉 #3" }
    ];

    for (const slot of podiumSlots) {
      const entry = resolvedAssets[slot.idx];
      if (!entry) continue;

      // Свечение под 1 местом
      if (slot.idx === 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(slot.x, slot.y, slot.r + 12, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(229, 179, 70, 0.14)";
        ctx.fill();
        ctx.restore();
      }

      drawCircularAvatar(ctx, entry.img, entry.sprite, slot.x, slot.y, slot.r, slot.color, 4);

      ctx.textAlign = "center";
      ctx.fillStyle = slot.color;
      ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(slot.medal, slot.x, slot.y - slot.r - 12);

      ctx.fillStyle = "#eef3fb";
      ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(truncateText(ctx, entry.item.name, 190), slot.x, slot.y + slot.r + 28);

      if (isGlobal) {
        ctx.fillStyle = "#a9c6ff";
        ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(
          `${Number(entry.item.globalScore || 0).toFixed(1)} очк.`,
          slot.x,
          slot.y + slot.r + 50
        );
      }
    }
  }

  // Список #4..#30 в 2 колонки
  const startY = headerH + podiumH + listPaddingTop;
  const colW = 404;
  const colGap = 24;
  const leftX = (width - (colW * 2 + colGap)) / 2;

  for (let i = 0; i < restItems.length; i++) {
    const entry = resolvedAssets[i + 3];
    const rank = isGlobal ? i + 4 : entry.item.sessionScore || i + 4;
    const col = i % 2;
    const row = Math.floor(i / 2);

    const cardX = leftX + col * (colW + colGap);
    const cardY = startY + row * rowH;

    drawRoundedRect(ctx, cardX, cardY, colW, 48, 14);
    ctx.fillStyle = "rgba(37, 50, 75, 0.72)";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(148, 173, 212, 0.18)";
    ctx.stroke();

    // Номер места
    ctx.textAlign = "left";
    ctx.fillStyle = "#9eb0ca";
    ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`#${rank}`, cardX + 14, cardY + 30);

    // Аватар
    drawCircularAvatar(
      ctx,
      entry.img,
      entry.sprite,
      cardX + 74,
      cardY + 24,
      17,
      "rgba(148, 173, 212, 0.35)",
      1.5
    );

    // Имя
    ctx.fillStyle = "#e6edf7";
    ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, entry.item.name, 200), cardX + 102, cardY + 30);

    // Очки справа (для глобального)
    if (isGlobal) {
      ctx.textAlign = "right";
      ctx.fillStyle = "#a9c6ff";
      ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(Number(entry.item.globalScore || 0).toFixed(1), cardX + colW - 14, cardY + 30);
    }
  }

  // Водяной знак внизу
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(158, 176, 202, 0.65)";
  ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
  ctx.fillText("BubbleQuiz • alexxxsus3000.github.io", width / 2, height - 22);

  return canvas;
}

async function shareOrDownloadCanvas(canvas, fileName, shareTitle) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Canvas toBlob failed");

  if (isTelegramMiniApp() && typeof navigator.share === "function") {
    try {
      const file = new File([blob], fileName, { type: "image/png" });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title: shareTitle, files: [file] });
        return { method: "share" };
      }
    } catch (err) {
      if (err?.name === "AbortError") {
        return { method: "cancelled" };
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { method: "download" };
}

export async function exportPersonalTopImage(list, gameSeconds, localCharacters = []) {
  const canvas = await renderPosterCanvas({
    title: "🏆 BubbleQuiz — Мой ТОП",
    subtitle: `Время: ${formatTime(gameSeconds)} • Персонажей: ${list.length}`,
    items: list,
    isGlobal: false,
    localCharacters
  });
  return shareOrDownloadCanvas(canvas, "BubbleQuiz-My-Top.png", "BubbleQuiz — Мой ТОП");
}

export async function exportGlobalTopImage(list, totalRuns, localCharacters = []) {
  const canvas = await renderPosterCanvas({
    title: "🌐 BubbleQuiz — Глобальный ТОП",
    subtitle: `Участников: ${Number(totalRuns) || 0} • Персонажей: ${list.length}`,
    items: list,
    isGlobal: true,
    localCharacters
  });
  return shareOrDownloadCanvas(canvas, "BubbleQuiz-Global-Top.png", "BubbleQuiz — Глобальный ТОП");
}
