(() => {
  'use strict';

  function pickWeighted(list) {
    if (!Array.isArray(list) || list.length === 0) return null;
    const total = list.reduce((s, item) => s + (item.weight || 1), 0);
    let r = Math.random() * total;
    for (const item of list) {
      r -= item.weight || 1;
      if (r <= 0) return item;
    }
    return list[list.length - 1];
  }

  class MediaPackPlayer {
    constructor(container, onClipEnded) {
      this.container = container;
      this.onClipEnded = onClipEnded;
      this.pack = null;
      this.activeAction = 'idle';
      this.activeSlot = 0;
      this.imageTimer = null;
      this.playToken = 0;

      this.videos = [this.createVideoEl(), this.createVideoEl()];
      this.img = document.createElement('img');
      this.img.className = 'media-layer hidden';
      this.img.draggable = false;

      this.container.appendChild(this.videos[0]);
      this.container.appendChild(this.videos[1]);
      this.container.appendChild(this.img);
    }

    createVideoEl() {
      const v = document.createElement('video');
      v.className = 'media-layer hidden';
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.disablePictureInPicture = true;
      v.addEventListener('ended', () => {
        if (v !== this.videos[this.activeSlot]) return;
        if (!v.loop && this.onClipEnded) this.onClipEnded(this.activeAction);
      });
      return v;
    }

    setPack(pack) {
      this.pack = pack;
      if (this.imageTimer) {
        clearTimeout(this.imageTimer);
        this.imageTimer = null;
      }
      for (const v of this.videos) {
        v.classList.add('hidden');
        try {
          v.pause();
        } catch {
          // ignore
        }
      }
      this.img.classList.add('hidden');
    }

    resolveClips(action) {
      if (!this.pack) return [];
      if (this.pack.actions?.[action]?.length) return this.pack.actions[action];
      if (this.pack.states?.[action]?.length) return this.pack.states[action];
      if (action === 'walk' && this.pack.states?.wander?.length) return this.pack.states.wander;
      if (this.pack.states?.idle?.length) return this.pack.states.idle;
      return Object.values(this.pack.states || {}).find((arr) => arr.length > 0) || [];
    }

    play(action) {
      this.activeAction = action;
      if (this.imageTimer) {
        clearTimeout(this.imageTimer);
        this.imageTimer = null;
      }
      const clip = pickWeighted(this.resolveClips(action));
      if (!clip) return false;
      const token = ++this.playToken;

      if (clip.mediaType === 'image') {
        for (const v of this.videos) {
          v.classList.add('hidden');
          v.pause();
        }
        this.img.src = clip.url;
        this.img.classList.remove('hidden');
        return true;
      }

      const nextSlot = 1 - this.activeSlot;
      const nextVideo = this.videos[nextSlot];
      const prevVideo = this.videos[this.activeSlot];
      nextVideo.loop = clip.loop || action === 'drag' || action === 'walk' || action === 'thinking' || action === 'working';
      nextVideo.playbackRate = clip.playbackRate || 1;
      if (nextVideo.src !== clip.url) nextVideo.src = clip.url;
      else {
        try {
          nextVideo.currentTime = 0;
        } catch {
          // ignore
        }
      }

      const swapIn = () => {
        if (token !== this.playToken) return;
        this.img.classList.add('hidden');
        nextVideo.classList.remove('hidden');
        prevVideo.classList.add('hidden');
        try {
          prevVideo.pause();
        } catch {
          // ignore
        }
        this.activeSlot = nextSlot;
      };

      const startPlay = () => {
        if (token !== this.playToken) return;
        const p = nextVideo.play();
        if (p && typeof p.then === 'function') p.then(swapIn).catch(swapIn);
        else swapIn();
      };

      if (nextVideo.readyState >= 2) startPlay();
      else {
        nextVideo.addEventListener('canplay', startPlay, { once: true });
        nextVideo.load();
      }
      return true;
    }
  }

  window.AgyMediaPlayer = MediaPackPlayer;
})();
