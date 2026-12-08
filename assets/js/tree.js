/* Magical Winter — 3D ASCII tree renderer.

   The tree is a point cloud: foliage on a tiered cone, garland bulbs on helices,
   ornaments just outside the surface. Every frame the cloud is rotated, tilted,
   perspective-projected and rasterised into a character grid. A z-buffer keeps
   the nearest point per cell, so branches in front genuinely hide the ones behind. */

import { ORNAMENT_SETS, SIZES, buildPalette, lightLevel } from './config.js';

const TILT = 0.11;          // camera looks very slightly down on the tree
const CAMERA = 2.6;         // perspective distance, in tree units
const BASE_RADIUS = 0.42;   // widest cone radius
const FOLIAGE_CHARS = ['^', '^', '^', '*', '*', '*', '/', '\\', '~', '#', 'x'];
const BULB_CHARS = ['o', 'o', '*', '+'];
const STAR_SPRITE = ['  *  ', ' \\|/ ', '--@--', ' /|\\ ', '  *  '];
const TRUNK_SPRITE = [' | ', ' | ', '|||'];
const GIFT_A = [' _ ', '/_\\', '|_|'];
const GIFT_B = ['+--+', '|##|', '+--+'];
const NAME_ROW_Y = 0.33;
const NAME_COLOR = 32;
const TRUNK_COLOR = 34;

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

export class TreeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 600;
    this.h = 600;
    this.dpr = 1;

    this.state = {
      name: '',
      theme: 'traditional',
      size: 'medium',
      ornament: 'baubles',
      lights: 'twinkle',
    };

    const palette = buildPalette(this.state.theme);
    this.palette = palette.colors;
    this.glowPalette = palette.glows;

    this.points = [];
    this.angle = 0.45;
    this.clock = 0;
    this.build = 1;
    this.reduceMotion = false;
    this.maxPoints = 2200;

    this.cols = 1;
    this.rows = 1;
    this.cellW = 8;
    this.cellH = 12;
    this.fontPx = 11;
    this.scale = 200;
    this.cx = 300;
    this.baseY = 500;

    this.zBuf = new Float32Array(0);
    this.glyphBuf = new Uint16Array(0);
    this.colorBuf = new Uint8Array(0);
    this.buckets = Array.from({ length: 40 }, () => []);
    this.glows = [];
    this.glowSprites = [];
    this.charCache = new Map();
    this.groundGrad = null;


    this._cosA = 1;
    this._sinA = 0;
    this._cosT = Math.cos(TILT);
    this._sinT = Math.sin(TILT);
  }

  setState(next) {
    const themeChanged = next.theme && next.theme !== this.state.theme;
    this.state = { ...this.state, ...next };
    if (themeChanged) {
      const palette = buildPalette(this.state.theme);
      this.palette = palette.colors;
      this.glowPalette = palette.glows;
      this.glowSprites.length = 0;
    }

  }

  restart() {
    this.update(0);
    this.build = this.reduceMotion ? 1 : 0;
    this.angle = 0.35;

  }

  /* Cone radius at a normalised height (0 = base, 1 = tip). */
  radiusAt(y) {
    const t = clamp((y - 0.035) / 0.965, 0, 1);
    const taper = Math.pow(1 - t, 0.9);
    const skirts = 0.8 + 0.2 * Math.abs(Math.sin(t * Math.PI * 3.1 + 0.5));
    return BASE_RADIUS * taper * skirts;
  }

  resize(width, height, dpr, layout = {}) {
    this.w = width;
    this.h = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rows = SIZES[this.state.size] ? SIZES[this.state.size].rows : 36;
    const treeTop = height * (layout.top ?? 0.085);
    const treeBottom = height * (layout.bottom ?? 0.885);
    const treeH = Math.max(120, treeBottom - treeTop);
    const rowTarget = Math.max(16, Math.min(rows, Math.floor(treeH / 6)));

    this.fontPx = clamp((treeH / rowTarget) * 0.95, 5, 34);
    this.cellH = this.fontPx * 1.02;

    ctx.font = `400 ${this.fontPx.toFixed(2)}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
    const measured = ctx.measureText('M').width;
    this.cellW = Math.max(2.5, measured > 0 ? measured : this.fontPx * 0.6);

    this.cols = Math.max(8, Math.ceil(width / this.cellW));
    this.rows = Math.max(8, Math.ceil(height / this.cellH));

    const halfPx = Math.min(width * 0.36, treeH * 0.5, 470);
    this.scale = Math.min(halfPx / BASE_RADIUS, treeH / 1.12);
    this.cx = width / 2;
    this.baseY = treeBottom - this.scale * 0.02;

    const cells = this.cols * this.rows;
    this.zBuf = new Float32Array(cells);
    this.glyphBuf = new Uint16Array(cells);
    this.colorBuf = new Uint8Array(cells);
    this.zBuf.fill(Infinity);

    this.groundGrad = ctx.createRadialGradient(
      this.cx, this.baseY + this.cellH, 0,
      this.cx, this.baseY + this.cellH, Math.max(40, this.scale * 0.7),
    );
    this.groundGrad.addColorStop(0, 'rgba(130,205,240,0.15)');
    this.groundGrad.addColorStop(0.55, 'rgba(90,150,200,0.06)');
    this.groundGrad.addColorStop(1, 'rgba(10,20,40,0)');

    this.rebuild();

  }

  /* Build the point cloud for the current canvas size and tree size. */
  rebuild() {
    const { scale, cellW, cellH } = this;
    const baseHalfCells = (BASE_RADIUS * scale) / cellW;
    const tallCells = scale / cellH;
    const area = baseHalfCells * 2 * tallCells * 0.5;
    const count = clamp(Math.round(area * 2.2), 560, this.maxPoints);

    const points = [];
    const add = (x, y, z, kind, extra) => {
      points.push({ x, y, z, kind, theta: Math.atan2(z, x), phase: Math.random() * Math.PI * 2, ...extra });
    };

    // Foliage — stratified sampling so the cone fills evenly, with a little jitter.
    for (let i = 0; i < count; i++) {
      const q = (i + Math.random()) / count;
      const y = 0.035 + 0.965 * q;
      const rMax = this.radiusAt(y);
      const theta = Math.random() * Math.PI * 2;
      const r = rMax * (0.8 + 0.2 * Math.random());
      const code = FOLIAGE_CHARS[Math.floor(Math.random() * FOLIAGE_CHARS.length)].charCodeAt(0);
      const bias = Math.random() * 0.7 - 0.35;
      add(Math.cos(theta) * r, y, Math.sin(theta) * r, 0, { code, bias });
    }

    // Ornaments sit just outside the foliage shell so they read clearly.
    const ornamentCount = clamp(Math.round(count * 0.045), 16, 48);
    for (let i = 0; i < ornamentCount; i++) {
      const y = 0.06 + Math.random() * 0.86;
      const theta = Math.random() * Math.PI * 2;
      const r = this.radiusAt(y) * 1.035;
      add(Math.cos(theta) * r, y, Math.sin(theta) * r, 1, {
        tint: i % 4,
        slot: i,
      });
    }

    // Three light strands spiralling up the tree.
    const strands = 3;
    const perStrand = 14;
    for (let s = 0; s < strands; s++) {
      for (let j = 0; j < perStrand; j++) {
        const t = (j + 0.5) / perStrand;
        const y = 0.06 + t * 0.88;
        const theta = t * Math.PI * 2 * 1.45 + s * ((Math.PI * 2) / strands);
        const r = this.radiusAt(y) * 1.05;
        add(Math.cos(theta) * r, y, Math.sin(theta) * r, 2, {
          tint: (s + j) % 4,
          phase: j * 0.62 + s * 2.1,
        });
      }
    }

    this.points = points;
  }

  project(x, y, z) {
    const xr = x * this._cosA - z * this._sinA;
    const zr = x * this._sinA + z * this._cosA;
    const yt = y * this._cosT - zr * this._sinT;
    const zt = y * this._sinT + zr * this._cosT;
    const persp = CAMERA / (CAMERA + zt);
    return {
      sx: this.cx + xr * this.scale * persp,
      sy: this.baseY - yt * this.scale * persp,
      zt,
      persp,
    };
  }

  /* Rasterise the point cloud into the character grid. */
  computeFrame(build = this.build) {
    const { cols, rows, cellW, cellH, zBuf, glyphBuf, colorBuf } = this;
    zBuf.fill(Infinity);
    glyphBuf.fill(0);
    colorBuf.fill(0);
    for (let i = 0; i < this.buckets.length; i++) this.buckets[i].length = 0;
    this.glows.length = 0;

    this._cosA = Math.cos(this.angle);
    this._sinA = Math.sin(this.angle);
    this._cosT = Math.cos(TILT);
    this._sinT = Math.sin(TILT);

    const pattern = this.state.lights;
    const ornamentGlyphs = (ORNAMENT_SETS[this.state.ornament] || ORNAMENT_SETS.baubles).glyphs;
    const reveal = build;

    for (let n = 0; n < this.points.length; n++) {
      const p = this.points[n];
      const edge = reveal * 1.04 - (1 - p.y);
      if (edge < 0) continue;

      let y = p.y;
      if (edge < 0.08) y += (0.08 - edge) * 0.7; // each ring drops into place

      const xr = p.x * this._cosA - p.z * this._sinA;
      const zr = p.x * this._sinA + p.z * this._cosA;
      const yt = y * this._cosT - zr * this._sinT;
      const zt = y * this._sinT + zr * this._cosT;
      const persp = CAMERA / (CAMERA + zt);
      const sx = this.cx + xr * this.scale * persp;
      const sy = this.baseY - yt * this.scale * persp;
      const gx = Math.floor(sx / cellW);
      const gy = Math.floor(sy / cellH);
      if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) continue;
      const idx = gy * cols + gx;
      if (zt >= zBuf[idx]) continue; // farther points stack behind
      zBuf[idx] = zt;

      let code = 0;
      let color = 0;

      if (p.kind === 0) {
        const depth = clamp((persp - 0.81) / 0.46, 0, 1);
        const band = Math.min(4, Math.max(0, Math.floor(p.y * 5)));
        const shadeIdx = clamp(Math.floor(depth * 3.4 - 0.5 + p.bias), 0, 3);
        color = band * 4 + shadeIdx;
        code = p.code;
      } else if (p.kind === 1) {
        const tw = 0.68 + 0.32 * Math.sin(this.clock * 1.7 + p.phase);
        const level = tw > 0.9 ? 2 : tw > 0.76 ? 1 : 0;
        color = 20 + p.tint * 3 + level;
        code = ornamentGlyphs[p.slot % ornamentGlyphs.length].charCodeAt(0);
      } else {
        const lv = lightLevel(pattern, this.clock, p.phase, p.y, p.theta);
        const level = lv > 0.78 ? 2 : lv > 0.5 ? 1 : 0;
        color = 20 + p.tint * 3 + level;
        code = BULB_CHARS[Math.min(BULB_CHARS.length - 1, Math.floor(lv * 4))].charCodeAt(0);
        if (level === 2 && this.glows.length < 44) {
          this.glows.push({ x: sx, y: sy, r: cellW * 3.6, c: color, a: 0.5 });
        }
      }

      glyphBuf[idx] = code;
      colorBuf[idx] = color;
    }

    if (reveal > 0.5) this.stamp(TRUNK_SPRITE, 0, -0.02, 0, TRUNK_COLOR);
    if (reveal > 0.93) {
      this.stamp(GIFT_A, -0.3, -0.05, 0.16, 35);
      this.stamp(GIFT_B, 0.29, -0.05, -0.06, 36);
      this.stamp(GIFT_A, 0.06, -0.045, -0.3, 37);
    }
    if (reveal > 0.74) {
      this.stamp(STAR_SPRITE, 0, 1.05, 0, NAME_COLOR, 0.55);
    }
    if (reveal > 0.88) this.stampName();

    // Bucket cells by palette index so drawing needs only a handful of state changes.
    for (let i = 0; i < glyphBuf.length; i++) {
      const code = glyphBuf[i];
      if (!code) continue;
      const bucket = this.buckets[colorBuf[i]];
      if (bucket) bucket.push(i);
    }

  }

  stamp(sprite, x, y, z, color, glow = 0) {
    const pr = this.project(x, y, z);
    const wide = sprite[0].length;
    const tall = sprite.length;
    const col0 = Math.round(pr.sx / this.cellW - wide / 2);
    const row0 = Math.round(pr.sy / this.cellH - tall / 2);

    for (let r = 0; r < tall; r++) {
      const line = sprite[r];
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (ch === ' ') continue;
        const gx = col0 + c;
        const gy = row0 + r;
        if (gx < 0 || gy < 0 || gx >= this.cols || gy >= this.rows) continue;
        const idx = gy * this.cols + gx;
        this.glyphBuf[idx] = ch.charCodeAt(0);
        this.colorBuf[idx] = color;
        this.zBuf[idx] = -1e9;
      }
    }

    if (glow > 0) {
      this.glows.push({
        x: pr.sx,
        y: pr.sy,
        r: Math.max(this.cellW * 6, this.scale * 0.14),
        c: color,
        a: glow,
      });
    }
  }

  /* The name is written straight into the grid, so it also appears in copied ASCII. */
  stampName() {
    const raw = (this.state.name || '').trim();
    const label = Array.from((raw || 'Merry Christmas').toUpperCase()).slice(0, 18).join('');
    const chars = Array.from(label);
    if (!chars.length) return;

    const pr = this.project(0, NAME_ROW_Y, 0);
    const row = Math.round(pr.sy / this.cellH);
    if (row < 0 || row >= this.rows) return;

    const maxCells = this.cols - 2;
    let step = chars.length <= 9 ? 2 : 1;
    let span = (chars.length - 1) * step + 1;
    if (span > maxCells) {
      step = 1;
      span = chars.length;
    }
    if (span > maxCells) return;

    const start = Math.max(1, Math.round((this.cols - span) / 2));

    // Clear a one-row band so the letters read clearly against the branches.
    for (let gx = start - 1; gx <= start + span; gx++) {
      if (gx < 0 || gx >= this.cols) continue;
      const cell = row * this.cols + gx;
      this.glyphBuf[cell] = 0;
      this.colorBuf[cell] = 0;
      this.zBuf[cell] = -1e9;
    }

    for (let i = 0; i < chars.length; i++) {
      const gx = start + i * step;
      if (gx < 0 || gx >= this.cols) continue;
      const idx = row * this.cols + gx;
      this.glyphBuf[idx] = chars[i].charCodeAt(0);
      this.colorBuf[idx] = NAME_COLOR;
      this.zBuf[idx] = -1e9;
      if (i % 3 === 0 && this.glows.length < 60) {
        this.glows.push({
          x: (gx + 0.5) * this.cellW,
          y: (row + 0.5) * this.cellH,
          r: this.cellW * 3.4,
          c: NAME_COLOR,
          a: 0.3,
        });
      }
    }
  }

  charOf(code) {
    if (!code) return '';
    let ch = this.charCache.get(code);
    if (!ch) {
      ch = String.fromCharCode(code);
      this.charCache.set(code, ch);
    }
    return ch;
  }

  getGlowSprite(index) {
    if (this.glowSprites[index]) return this.glowSprites[index];
    if (typeof document === 'undefined') return null;
    const sprite = document.createElement('canvas');
    const size = 64;
    sprite.width = size;
    sprite.height = size;
    const g = sprite.getContext('2d');
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, this.glowPalette[index] || 'rgba(255,255,255,0.5)');
    grad.addColorStop(0.45, (this.glowPalette[index] || 'rgba(255,255,255,0.5)').replace(/,[\d.]+\)$/, ',0.18)'));
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    this.glowSprites[index] = sprite;
    return sprite;
  }

  paint(clear = true) {
    const ctx = this.ctx;
    if (clear) ctx.clearRect(0, 0, this.w, this.h);

    if (this.groundGrad) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = this.groundGrad;
      ctx.beginPath();
      ctx.ellipse(this.cx, this.baseY + this.cellH * 0.4, this.scale * 0.66, this.cellH * 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (this.glows.length) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.glows.length; i++) {
        const g = this.glows[i];
        const sprite = this.getGlowSprite(g.c);
        if (!sprite) continue;
        ctx.globalAlpha = g.a;
        ctx.drawImage(sprite, g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    ctx.font = `400 ${this.fontPx.toFixed(2)}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const { cols, cellW, cellH } = this;
    for (let ci = 0; ci < this.buckets.length; ci++) {
      const cells = this.buckets[ci];
      if (!cells.length) continue;
      ctx.fillStyle = this.palette[ci];
      for (let k = 0; k < cells.length; k++) {
        const i = cells[k];
        const ch = this.charOf(this.glyphBuf[i]);
        if (!ch) continue;
        const gx = i % cols;
        const gy = (i / cols) | 0;
        ctx.fillText(ch, (gx + 0.5) * cellW, (gy + 0.5) * cellH);
      }
    }
  }

  draw(clear = true) {
    this.computeFrame();
    this.paint(clear);
  }

  update(dt) {
    if (!(dt > 0)) return;
    this.clock += dt;
    this.angle += dt * (this.reduceMotion ? 0.06 : 0.3);
    const buildTime = this.reduceMotion ? 0.35 : 2.6;
    this.build = Math.min(1, this.build + dt / buildTime);
  }

  /* Plain-text version of the current frame, ready to paste into a monospace chat. */
  ascii() {
    this.computeFrame(1);
    const lines = [];
    for (let gy = 0; gy < this.rows; gy++) {
      let line = '';
      for (let gx = 0; gx < this.cols; gx++) {
        const code = this.glyphBuf[gy * this.cols + gx];
        line += code ? String.fromCharCode(code) : ' ';
      }
      lines.push(line.replace(/\s+$/, ''));
    }
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    const name = (this.state.name || '').trim().toUpperCase();
    return `\n${lines.join('\n')}\n\nMerry Christmas${name ? `, ${name}` : ''}!\n`;
  }
}
