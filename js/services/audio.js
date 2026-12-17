// js/services/audio.js
// Управление фоновой музыкой, мгновенным звуком лопания (Web Audio API) и MediaSession

import { GAME_CONFIG } from "../config.js";

export class AudioManager {
  constructor(options = {}) {
    this.bgMusicSrc = options.bgMusicSrc || GAME_CONFIG.bgMusicSrc;
    this.popSoundSrc = options.popSoundSrc || GAME_CONFIG.popSoundSrc;
    this.bgVolume = options.bgVolume ?? 0.14;
    this.popVolume = options.popVolume ?? 0.35;

    this._bgMusic = null;
    this._audioCtx = null;
    this._popBuffer = null;
    this._popLoading = null;
    this._popFallback = null;
  }

  _clearMediaSession() {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = "none";
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.setActionHandler("play", null);
      navigator.mediaSession.setActionHandler("pause", null);
      navigator.mediaSession.setActionHandler("stop", null);
    } catch (_) {}
  }

  _ensureAudioContext() {
    if (this._audioCtx) return this._audioCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    this._audioCtx = new Ctx();
    return this._audioCtx;
  }

  preloadPopSound() {
    if (this._popBuffer || this._popLoading) return this._popLoading;
    const ctx = this._ensureAudioContext();
    if (!ctx) return null;

    this._popLoading = fetch(this.popSoundSrc)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
      .then((decoded) => {
        if (decoded) this._popBuffer = decoded;
      })
      .catch(() => {})
      .finally(() => {
        this._popLoading = null;
      });

    return this._popLoading;
  }

  _ensureBgMusic() {
    if (!this._bgMusic) {
      this._bgMusic = new Audio(this.bgMusicSrc);
    } else if (!this._bgMusic.getAttribute("src")) {
      this._bgMusic.src = this.bgMusicSrc;
    }
    this._bgMusic.loop = true;
    this._bgMusic.volume = this.bgVolume;
    return this._bgMusic;
  }

  playBgMusic() {
    this.preloadPopSound();
    const audio = this._ensureBgMusic();
    audio.play().catch(() => {});
  }

  pauseBgMusic() {
    if (this._bgMusic && !this._bgMusic.paused) {
      this._bgMusic.pause();
    }
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "paused";
      } catch (_) {}
    }
  }

  stopBgMusic() {
    if (this._bgMusic) {
      try {
        this._bgMusic.pause();
        this._bgMusic.currentTime = 0;
        this._bgMusic.removeAttribute("src");
        this._bgMusic.load();
      } catch (_) {}
      this._bgMusic = null;
    }
    this._clearMediaSession();
  }

  playPopSound() {
    const ctx = this._ensureAudioContext();
    if (ctx && this._popBuffer) {
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createBufferSource();
      source.buffer = this._popBuffer;
      const gain = ctx.createGain();
      gain.gain.value = this.popVolume;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(0);
      return;
    }

    this.preloadPopSound();
    if (!this._popFallback) {
      this._popFallback = new Audio(this.popSoundSrc);
      this._popFallback.volume = this.popVolume;
    }
    const sound = this._popFallback.cloneNode();
    sound.volume = this.popVolume;
    sound.play().catch(() => {});
  }
}
