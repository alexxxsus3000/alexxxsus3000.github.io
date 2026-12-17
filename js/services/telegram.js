// js/services/telegram.js
// Интеграция с Telegram Mini Apps (WebApp API) с безопасным фолбэком для обычного браузера

function getWebApp() {
  return window.Telegram?.WebApp || null;
}

export function isTelegramMiniApp() {
  const tg = getWebApp();
  return Boolean(tg && tg.initData);
}

export function getVoterKey() {
  const tgUserId = getWebApp()?.initDataUnsafe?.user?.id;
  if (tgUserId !== undefined && tgUserId !== null && String(tgUserId).trim() !== "") {
    return `tg_${String(tgUserId).replace(/[^a-zA-Z0-9_-]/g, "")}`;
  }

  const storageKey = "bubblequiz_voter_id_v1";
  try {
    let localId = localStorage.getItem(storageKey);
    if (!localId) {
      localId =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(storageKey, localId);
    }
    return `web_${localId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  } catch (_) {
    return null;
  }
}

export function initTelegramApp() {
  const tg = getWebApp();
  if (!tg) return false;

  try {
    tg.ready();
    tg.expand();
    tg.disableVerticalSwipes?.();

    const syncViewport = () => {
      const h = tg.viewportStableHeight || tg.viewportHeight;
      if (typeof h === "number" && h > 0) {
        document.documentElement.style.setProperty("--tg-viewport-stable-height", `${h}px`);
      }
    };

    syncViewport();
    tg.onEvent?.("viewportChanged", syncViewport);
    return true;
  } catch (_) {
    return false;
  }
}

export function hapticImpact(style = "light") {
  const tg = getWebApp();
  try {
    tg?.HapticFeedback?.impactOccurred?.(style);
  } catch (_) {}
}

export function setupTelegramBackButton(onBack) {
  const tg = getWebApp();
  if (!tg?.BackButton || typeof onBack !== "function") return;

  try {
    tg.BackButton.onClick(onBack);
  } catch (_) {}
}

export function setTelegramBackButtonVisible(visible) {
  const tg = getWebApp();
  if (!tg?.BackButton) return;

  try {
    if (visible) {
      tg.BackButton.show();
    } else {
      tg.BackButton.hide();
    }
  } catch (_) {}
}
