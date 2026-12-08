/* Magical Winter — background canvas: aurora veils, stars, hills and snowfall.
   Everything is drawn in CSS pixels; the canvas is scaled by devicePixelRatio. */

const TAU = Math.PI * 2;

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

const AURORA_BANDS = [
  { x: 0.26, y: 0.24, rx: 0.46, ry: 0.2, color: [79, 240, 208], base: 0.11, speed: 0.05, phase: 0.0 },
  { x: 0.74, y: 0.16, rx: 0.42, ry: 0.17, color: [169, 150, 255], base: 0.1, speed: 0.037, phase: 1.9 },
  { x: 0.5, y: 0.42, rx: 0.6, ry: 0.24, color: [143, 208, 255], base: 0.07, speed: 0.026, phase: 3.4 },
  { x: 0.9, y: 0.38, rx: 0.3, ry: 0.14, color: [104, 240, 214], base: 0.06, speed: 0.06, phase: 5.1 },
];

const STYLE_INTENSITY = { midnight: 0.75, aurora: 1.55, snowfield: 0.45 };

export class WinterScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.w = 300;
    this.h = 300;
    this.dpr = 1;
    this.t = 0;
    this.style = 'midnight';
    this.reduceMotion = false;
    this.lowPower = false;
    this.skyGrad = null;
    this.horizon = null;
    this.stars = [];
    this.snow = [];
  }

  setStyle(style) {
    if (style === this.style) return;
    this.style = style;
    this.buildParticles();
    this.buildStars();
  }

  resize(width, height, dpr) {
    this.w = width;
    this.h = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    this.skyGrad.addColorStop(0, '#030812');
    this.skyGrad.addColorStop(0.52, '#071226');
    this.skyGrad.addColorStop(1, '#0a1c31');

    this.horizon = ctx.createRadialGradient(
      width * 0.5, height * 0.98, 0,
      width * 0.5, height * 0.98, Math.max(width, height) * 0.62,
    );
    this.horizon.addColorStop(0, 'rgba(126,206,238,0.16)');
    this.horizon.addColorStop(0.45, 'rgba(84,148,196,0.07)');
    this.horizon.addColorStop(1, 'rgba(0,0,0,0)');

    this.buildStars();
    this.buildParticles();
  }

  buildStars() {
    const count = clamp(Math.round((this.w * this.h) / 7600), 45, 160);
    const bright = clamp(Math.round(count * 0.06), 3, 9);
    const stars = [];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h * 0.78,
        r: Math.random() < 0.85 ? 1 : 1.7,
        a: 0.25 + Math.random() * 0.6,
        phase: Math.random() * TAU,
        cross: i < bright,
      });
    }
    this.stars = stars;
  }

  buildParticles() {
    const area = this.w * this.h;
    let count = clamp(Math.round(area / 11000), 32, 150);
    if (this.lowPower) count = Math.round(count * 0.62);
    if (this.reduceMotion) count = Math.round(count * 0.45);
    if (this.style === 'snowfield') count = Math.round(count * 1.5);

    const snow = [];
    for (let i = 0; i < count; i++) {
      const r = 0.6 + Math.random() * 2.1;
      snow.push({
        x: Math.random() * this.w,
        y: Math.random() * this.h,
        r,
        vy: 7 + r * 7 + Math.random() * 10,
        drift: 8 + Math.random() * 18,
        phase: Math.random() * TAU,
        alpha: 0.25 + Math.random() * 0.6,
      });
    }
    this.snow = snow;
  }

  update(dt) {
    this.t += dt;
    if (!(dt > 0)) return;
    const motion = this.reduceMotion ? 0.45 : 1;
    const w = this.w;
    const h = this.h;
    for (let i = 0; i < this.snow.length; i++) {
      const f = this.snow[i];
      f.y += f.vy * dt * motion;
      f.x += Math.sin(this.t * 0.7 + f.phase) * f.drift * dt * motion;
      if (f.y > h + 8) {
        f.y = -8;
        f.x = Math.random() * w;
      }
      if (f.x < -10) f.x = w + 8;
      else if (f.x > w + 10) f.x = -8;
    }
  }

  draw() {
    const ctx = this.ctx;
    const { w, h } = this;

    ctx.fillStyle = this.skyGrad;
    ctx.fillRect(0, 0, w, h);

    this.drawAurora(ctx);
    this.drawStars(ctx);

    ctx.fillStyle = this.horizon;
    ctx.fillRect(0, h * 0.35, w, h * 0.65);

    this.drawHills(ctx);
    this.drawSnow(ctx);
  }

  drawAurora(ctx) {
    const intensity = STYLE_INTENSITY[this.style] || 0.8;
    const drift = this.reduceMotion ? 0 : 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < AURORA_BANDS.length; i++) {
      const band = AURORA_BANDS[i];
      const wobble = Math.sin(this.t * band.speed + band.phase) * drift;
      const x = (band.x + wobble * 0.06) * this.w;
      const y = (band.y + Math.cos(this.t * band.speed * 1.3 + band.phase) * 0.02 * drift) * this.h;
      const rx = this.w * band.rx;
      const ry = this.h * band.ry;

      // Gradient lives in a unit circle that is scaled into an ellipse, so its
      // outer stop lands exactly on the ellipse edge and leaves no hard seam.
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(this.t * 0.02 + i) * 0.14);
      ctx.scale(rx, ry);

      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      const [r, g, b] = band.color;
      grad.addColorStop(0, `rgba(${r},${g},${b},${(band.base * intensity).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(${r},${g},${b},${(band.base * intensity * 0.35).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  drawStars(ctx) {
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      const twinkle = this.reduceMotion ? 0.8 : 0.55 + 0.45 * Math.sin(this.t * 1.3 + s.phase);
      ctx.fillStyle = `rgba(232,244,255,${(s.a * twinkle).toFixed(3)})`;
      ctx.fillRect(s.x, s.y, s.r, s.r);
      if (s.cross) {
        ctx.fillStyle = `rgba(191,233,255,${(0.14 * twinkle).toFixed(3)})`;
        ctx.fillRect(s.x - 3, s.y + s.r / 2 - 0.5, 7, 1);
        ctx.fillRect(s.x + s.r / 2 - 0.5, s.y - 3, 1, 7);
      }
    }
  }

  drawHills(ctx) {
    const { w, h } = this;

    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.9);
    ctx.bezierCurveTo(w * 0.18, h * 0.855, w * 0.33, h * 0.925, w * 0.52, h * 0.9);
    ctx.bezierCurveTo(w * 0.72, h * 0.872, w * 0.86, h * 0.93, w, h * 0.895);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = '#081426';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.955);
    ctx.bezierCurveTo(w * 0.22, h * 0.925, w * 0.4, h * 0.975, w * 0.6, h * 0.95);
    ctx.bezierCurveTo(w * 0.78, h * 0.928, w * 0.9, h * 0.972, w, h * 0.945);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = '#0a1a2e';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, h * 0.9);
    ctx.bezierCurveTo(w * 0.18, h * 0.855, w * 0.33, h * 0.925, w * 0.52, h * 0.9);
    ctx.bezierCurveTo(w * 0.72, h * 0.872, w * 0.86, h * 0.93, w, h * 0.895);
    ctx.strokeStyle = 'rgba(196,226,248,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawSnow(ctx) {
    const { snow } = this;
    for (let i = 0; i < snow.length; i++) {
      const f = snow[i];
      const alpha = f.alpha * (this.reduceMotion ? 0.7 : 0.75 + 0.25 * Math.sin(this.t * 1.5 + f.phase));
      ctx.fillStyle = `rgba(233,246,255,${alpha.toFixed(3)})`;
      if (f.r > 1.7) {
        const s = f.r * 1.6;
        ctx.fillRect(f.x - s / 2, f.y, s, 0.9);
        ctx.fillRect(f.x, f.y - s / 2, 0.9, s);
      } else {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, TAU);
        ctx.fill();
      }
    }
  }
}

