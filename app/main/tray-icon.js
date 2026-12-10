'use strict';

const { nativeImage } = require('electron');

function clampByte(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function createTrayIcon(status = 'idle') {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4);

  function blendPixel(x, y, r, g, b, a) {
    if (x < 0 || x >= size || y < 0 || y >= size || a <= 0) return;
    const idx = (y * size + x) * 4;
    const dstA = buf[idx + 3] / 255;
    const srcA = Math.max(0, Math.min(1, a));
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return;

    const dstB = dstA > 0 ? buf[idx] / dstA : 0;
    const dstG = dstA > 0 ? buf[idx + 1] / dstA : 0;
    const dstR = dstA > 0 ? buf[idx + 2] / dstA : 0;

    const outR = (r * srcA + dstR * dstA * (1 - srcA)) / outA;
    const outG = (g * srcA + dstG * dstA * (1 - srcA)) / outA;
    const outB = (b * srcA + dstB * dstA * (1 - srcA)) / outA;

    buf[idx] = clampByte(outB * outA);
    buf[idx + 1] = clampByte(outG * outA);
    buf[idx + 2] = clampByte(outR * outA);
    buf[idx + 3] = clampByte(outA * 255);
  }

  function drawCircle(cx, cy, radius, r, g, b, a = 1) {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        const cov = Math.max(0, Math.min(1, radius + 0.7 - d));
        if (cov > 0) blendPixel(x, y, r, g, b, a * cov);
      }
    }
  }

  function drawTriangle(ax, ay, bx, by, cx, cy, r, g, b) {
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-4) return;
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
        const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 >= -0.05 && w1 >= -0.05 && w2 >= -0.05) {
          blendPixel(x, y, r, g, b, 1);
        }
      }
    }
  }

  // Cute purple cat ears
  drawTriangle(5, 14, 8, 3, 14, 10, 88, 52, 148);
  drawTriangle(27, 14, 24, 3, 18, 10, 88, 52, 148);
  drawTriangle(7, 13, 8.8, 5.2, 13, 10.5, 255, 168, 204);
  drawTriangle(25, 13, 23.2, 5.2, 19, 10.5, 255, 168, 204);

  // Rich amethyst hair circle
  drawCircle(16, 17.5, 11.8, 72, 42, 128, 1);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 17.5);
      const cov = Math.max(0, Math.min(1, 10.4 + 0.7 - d));
      if (cov > 0) {
        const t = Math.max(0, Math.min(1, (y - 6) / 22));
        blendPixel(x, y, 182 - t * 34, 136 - t * 38, 250 - t * 18, cov);
      }
    }
  }

  // Plump mochi face
  for (let y = 12; y < 28; y += 1) {
    for (let x = 7; x < 25; x += 1) {
      const dx = (x + 0.5 - 16) / 7.8;
      const dy = (y + 0.5 - 19.6) / 6.3;
      const cov = Math.max(0, Math.min(1, 1.08 - Math.hypot(dx, dy)) * 6);
      if (cov > 0) blendPixel(x, y, 255, 243, 238, cov);
    }
  }

  // Signature heterochromia eyes: left ruby-rose, right honey-gold!
  drawCircle(12.3, 19.2, 2.2, 226, 48, 112, 1);
  drawCircle(19.7, 19.2, 2.2, 238, 166, 24, 1);
  drawCircle(11.7, 18.4, 0.8, 255, 255, 255, 1);
  drawCircle(19.1, 18.4, 0.8, 255, 255, 255, 1);

  // Status badge dot
  const badgeColors = {
    running: [138, 104, 255],
    waiting_bg: [245, 184, 65],
    done: [46, 206, 142],
    error: [244, 92, 112]
  };
  const color = badgeColors[status];
  if (color) {
    drawCircle(25.2, 25.2, 5.4, 255, 255, 255, 1);
    drawCircle(25.2, 25.2, 4.0, color[0], color[1], color[2], 1);
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

module.exports = { createTrayIcon };
