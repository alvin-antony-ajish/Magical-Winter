/* Renders a high-resolution, self-contained PNG of the current tree. */

import { TreeRenderer } from './tree.js';
import { WinterScene } from './scene.js';

const WIDTH = 1200;
const HEIGHT = 1500;

function drawTracked(ctx, text, centerX, y, spacing) {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((sum, w) => sum + w, 0) + spacing * Math.max(0, chars.length - 1);
  let x = centerX - total / 2;
  const previousAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + spacing;
  }
  ctx.textAlign = previousAlign;
}

export async function exportTreePNG(state) {
  if (document.fonts && document.fonts.load) {
    try {
      await document.fonts.load('400 40px "JetBrains Mono"');
      await document.fonts.load('italic 300 72px "Cormorant Garamond"');
      await document.fonts.ready;
    } catch (error) {
      /* Fallback fonts are fine. */
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');

  // The tree renderer clears its canvas when it resizes, so it is prepared first.
  const tree = new TreeRenderer(canvas);
  tree.maxPoints = 2600;
  tree.setState({
    name: state.name,
    theme: state.theme,
    size: state.size,
    ornament: state.ornament,
    lights: state.lights,
  });
  tree.resize(WIDTH, HEIGHT, 1, { top: 0.065, bottom: 0.73 });
  tree.build = 1;
  tree.clock = 4.2;
  tree.angle = 0.58;

  const backdrop = document.createElement('canvas');
  const scene = new WinterScene(backdrop);
  scene.lowPower = false;
  scene.resize(WIDTH, HEIGHT, 1);
  scene.setStyle(state.background);
  scene.resize(WIDTH, HEIGHT, 1);
  scene.update(11);
  scene.draw();
  ctx.drawImage(backdrop, 0, 0);

  tree.draw(false);

  // Hairline frame.
  ctx.strokeStyle = 'rgba(196,214,236,0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(40.5, 40.5, WIDTH - 81, HEIGHT - 81);

  const corner = 18;
  ctx.strokeStyle = 'rgba(191,233,255,0.4)';
  const edges = [
    [40.5, 40.5, 1, 1],
    [WIDTH - 40.5, 40.5, -1, 1],
    [40.5, HEIGHT - 40.5, 1, -1],
    [WIDTH - 40.5, HEIGHT - 40.5, -1, -1],
  ];
  for (const [x, y, dx, dy] of edges) {
    ctx.beginPath();
    ctx.moveTo(x + dx * corner, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * corner);
    ctx.stroke();
  }

  // Footer scrim and type.
  const footerHeight = 320;
  const scrim = ctx.createLinearGradient(0, HEIGHT - footerHeight, 0, HEIGHT);
  scrim.addColorStop(0, 'rgba(4,10,22,0)');
  scrim.addColorStop(0.55, 'rgba(4,10,22,0.72)');
  scrim.addColorStop(1, 'rgba(4,10,22,0.96)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, HEIGHT - footerHeight, WIDTH, footerHeight);

  const name = (state.name || '').trim();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';

  ctx.fillStyle = 'rgba(191,233,255,0.72)';
  ctx.font = '400 17px "JetBrains Mono", ui-monospace, monospace';
  drawTracked(ctx, 'MAGICAL WINTER', WIDTH / 2, HEIGHT - 208, 6);

  ctx.fillStyle = 'rgba(242,247,255,0.95)';
  ctx.font = 'italic 300 74px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(name ? `Merry Christmas, ${name}` : 'Merry Christmas', WIDTH / 2, HEIGHT - 132);

  ctx.fillStyle = 'rgba(196,214,236,0.4)';
  ctx.font = '400 15px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillText('an ASCII tree grown in the browser', WIDTH / 2, HEIGHT - 92);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas could not produce a PNG.'));
    }, 'image/png');
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
