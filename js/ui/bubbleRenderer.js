// js/ui/bubbleRenderer.js
// Отрисовка пузырей с верхним слоем bubble.png, поддержкой спрайт-атласов и кешированием DOM-обновлений

import { GAME_CONFIG } from "../config.js";
import { applySpriteToElement } from "./dom.js";

export class BubbleRenderer {
  constructor(containerEl, options = {}) {
    this.container = containerEl;
    this.onBubbleClick =
      typeof options.onBubbleClick === "function" ? options.onBubbleClick : null;
    this.overlayImage = options.overlayImage || GAME_CONFIG.overlayBubbleSrc;
    this.elements = new Map();
  }

  clear() {
    for (const record of this.elements.values()) {
      record?.wrap?.remove?.();
    }
    this.elements.clear();
  }

  render(bubbles, bubbleMetaMap = new Map()) {
    if (!this.container) return;

    const activeIds = new Set();

    for (const b of bubbles) {
      activeIds.add(b.id);
      const rawMeta = bubbleMetaMap.get(b.id);
      const meta = this._normalizeMeta(rawMeta);
      let record = this.elements.get(b.id);

      if (!record) {
        record = this._createBubbleElement(b, meta);
        this.container.appendChild(record.wrap);
        this.elements.set(b.id, record);
      } else {
        this._syncAvatarIfChanged(record, meta);
      }

      this._syncLabelIfChanged(record, meta);

      const x = (b.x - b.size / 2).toFixed(2);
      const y = (-b.y).toFixed(2);
      record.wrap.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }

    for (const [id, record] of this.elements.entries()) {
      if (!activeIds.has(id)) {
        record.wrap.remove();
        this.elements.delete(id);
      }
    }
  }

  showPopFeedback(bubble, { label = "", isDuel = false } = {}) {
    if (!this.container || !bubble) return;

    const fx = document.createElement("div");
    fx.className = isDuel ? "bubble-pop-fx is-duel" : "bubble-pop-fx";
    fx.style.width = `${bubble.size}px`;
    fx.style.height = `${bubble.size}px`;
    const x = (bubble.x - bubble.size / 2).toFixed(2);
    const y = (-bubble.y).toFixed(2);
    fx.style.transform = `translate3d(${x}px, ${y}px, 0)`;

    const ring = document.createElement("span");
    ring.className = "bubble-pop-fx__ring";
    fx.appendChild(ring);

    if (isDuel && label) {
      const tag = document.createElement("span");
      tag.className = "bubble-pop-fx__tag";
      tag.textContent = `✓ ${label}`;
      fx.appendChild(tag);
    }

    this.container.appendChild(fx);
    window.setTimeout(() => fx.remove(), 550);
  }

  _normalizeMeta(rawMeta) {
    if (!rawMeta) {
      return { name: "", image: "", sprite: null, misses: 0, isChain: false };
    }
    if (rawMeta.character) {
      const c = rawMeta.character;
      return {
        name: c.name || "",
        image: c.bubbleImage || c.image || "",
        sprite: c.sprite || null,
        misses: Number(c.misses || 0),
        isChain: Boolean(rawMeta.isChain)
      };
    }
    return {
      name: rawMeta.name || "",
      image: rawMeta.image || "",
      sprite: rawMeta.sprite || null,
      misses: Number(rawMeta.misses || 0),
      isChain: Boolean(rawMeta.isChain)
    };
  }

  _getAvatarKey(meta) {
    const sp = meta.sprite;
    if (sp && sp.atlas && sp.cols > 0 && sp.rows > 0) {
      return `s:${sp.atlas}:${sp.cols}:${sp.rows}:${sp.col}:${sp.row}`;
    }
    return `i:${meta.image || ""}`;
  }

  _syncAvatarIfChanged(record, meta) {
    const avatarKey = this._getAvatarKey(meta);
    if (record.lastAvatarKey === avatarKey) return;
    record.lastAvatarKey = avatarKey;

    const circleEl = record.circle;
    const sp = meta.sprite;
    if (sp && sp.atlas && sp.cols > 0 && sp.rows > 0) {
      applySpriteToElement(circleEl, sp);
      return;
    }

    circleEl.style.backgroundSize = "cover";
    circleEl.style.backgroundPosition = "center";
    circleEl.style.backgroundImage = meta.image ? `url("${meta.image}")` : "";
  }

  _syncLabelIfChanged(record, meta) {
    const name = meta.name;
    const misses = meta.misses;
    const showMisses = !meta.isChain && misses > 0;

    if (
      record.lastName === name &&
      record.lastMisses === misses &&
      record.lastShowMisses === showMisses
    ) {
      return;
    }

    record.lastName = name;
    record.lastMisses = misses;
    record.lastShowMisses = showMisses;

    record.nameSpan.textContent = name;
    if (showMisses) {
      record.missesSpan.textContent = `(${misses}/3)`;
      record.missesSpan.style.display = "inline";
    } else {
      record.missesSpan.textContent = "";
      record.missesSpan.style.display = "none";
    }

    record.label.style.display = name || showMisses ? "inline-flex" : "none";
  }

  _createBubbleElement(b, meta) {
    const wrap = document.createElement("div");
    wrap.id = b.id;
    wrap.className = b.isChain ? "soap-bubble is-chain" : "soap-bubble";
    wrap.style.width = `${b.size}px`;
    wrap.style.height = `${b.size}px`;

    wrap.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      this.onBubbleClick?.(b.id);
    });

    const backdrop = document.createElement("div");
    backdrop.className = "soap-bubble__backdrop";

    const circle = document.createElement("div");
    circle.className = "soap-bubble__avatar";

    const sheen = document.createElement("div");
    sheen.className = b.isChain ? "soap-bubble__shell is-chain" : "soap-bubble__shell";
    sheen.style.backgroundImage = `url("${this.overlayImage}")`;

    const label = document.createElement("div");
    label.className = "soap-bubble__label";

    const nameSpan = document.createElement("span");
    const missesSpan = document.createElement("span");
    missesSpan.className = "soap-bubble__misses";
    missesSpan.style.display = "none";

    label.append(nameSpan, missesSpan);
    wrap.append(backdrop, circle, sheen, label);

    const record = {
      wrap,
      circle,
      label,
      nameSpan,
      missesSpan,
      lastAvatarKey: null,
      lastName: null,
      lastMisses: null,
      lastShowMisses: null
    };

    this._syncAvatarIfChanged(record, meta);
    this._syncLabelIfChanged(record, meta);

    return record;
  }
}
