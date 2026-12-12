(() => {
  'use strict';

  class SoundFX {
    constructor() {
      this.ctx = null;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    tone(ctx, freq, startOffset, duration, gainPeak, type = 'sine', slideTo = null) {
      const now = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    play(kind) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      if (kind === 'done') {
        this.tone(ctx, 784, 0.0, 0.24, 0.085, 'triangle');
        this.tone(ctx, 1046.5, 0.085, 0.26, 0.095, 'triangle');
        this.tone(ctx, 1318.5, 0.17, 0.4, 0.105, 'sine');
        this.tone(ctx, 1568, 0.26, 0.42, 0.065, 'sine');
      } else if (kind === 'waiting') {
        this.tone(ctx, 659.25, 0.0, 0.22, 0.07, 'sine');
        this.tone(ctx, 880, 0.12, 0.34, 0.075, 'sine');
      } else if (kind === 'error') {
        this.tone(ctx, 440, 0.0, 0.22, 0.08, 'triangle', 392);
        this.tone(ctx, 349.23, 0.16, 0.36, 0.085, 'triangle', 293.66);
      } else if (kind === 'pop') {
        this.tone(ctx, 620, 0.0, 0.085, 0.05, 'sine', 920);
      } else if (kind === 'star') {
        // Delicate storybook music-box / star-chime double note
        this.tone(ctx, 1174.66, 0.0, 0.14, 0.034, 'sine');
        this.tone(ctx, 1567.98, 0.055, 0.20, 0.030, 'sine');
      } else if (kind === 'hat') {
        // Soft airy plush hat bounce
        this.tone(ctx, 385, 0.0, 0.10, 0.038, 'triangle', 540);
      } else if (kind === 'cheek') {
        // Warm delicate water-drop blush tone
        this.tone(ctx, 587.33, 0.0, 0.095, 0.030, 'sine', 740);
      } else if (kind === 'pulse') {
        // Whisper-soft arcane crystal shimmer on tool completion
        this.tone(ctx, 1046.5, 0.0, 0.11, 0.022, 'sine', 1318.5);
      } else if (kind === 'bonk') {
        this.tone(ctx, 260, 0.0, 0.11, 0.055, 'sine', 135);
      }
    }
  }

  window.AgySoundFX = SoundFX;
})();
