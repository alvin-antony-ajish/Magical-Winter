/* Magical Winter — shared configuration.
   Palettes are built once per theme so the renderer can batch text by colour index. */

export const THEMES = {
  traditional: { label: 'Traditional pine' },
  icy: { label: 'Icy blue' },
  magical: { label: 'Magical gradient' },
  golden: { label: 'Golden glow' },
  rainbow: { label: 'Rainbow' },
};

export const SIZES = {
  small: { label: 'Small', rows: 26 },
  medium: { label: 'Medium', rows: 36 },
  large: { label: 'Large', rows: 46 },
};

export const ORNAMENT_SETS = {
  baubles: { label: 'Glass baubles', glyphs: ['o', 'o', 'O', 'o', '*'] },
  stars: { label: 'Little stars', glyphs: ['*', '*', '+', 'x'] },
  candy: { label: 'Candy canes', glyphs: ['&', '&', '%', '@'] },
  mixed: { label: 'Mixed treasures', glyphs: ['o', '*', '+', '&', '@', '#'] },
};

export const LIGHT_PATTERNS = {
  twinkle: { label: 'Twinkle' },
  wave: { label: 'Slow wave' },
  spiral: { label: 'Spiral chase' },
  pulse: { label: 'Heartbeat pulse' },
  cascade: { label: 'Cascade' },
};

export const BACKGROUNDS = {
  midnight: { label: 'Midnight sky' },
  aurora: { label: 'Aurora veil' },
  snowfield: { label: 'Snowfield' },
};

export const LIGHT_COLORS = [
  [255, 209, 102],
  [255, 139, 154],
  [143, 240, 255],
  [201, 182, 255],
];

const THEME_STOPS = {
  traditional: [[18, 74, 48], [28, 108, 68], [52, 148, 94], [104, 198, 138], [176, 240, 198]],
  icy: [[40, 86, 116], [64, 124, 158], [104, 180, 212], [158, 218, 240], [224, 247, 255]],
  magical: [[46, 196, 170], [62, 198, 220], [100, 168, 246], [150, 146, 250], [200, 166, 255]],
  golden: [[104, 72, 26], [148, 106, 44], [196, 152, 70], [232, 190, 116], [255, 240, 204]],
};

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

function hslToRgb(h, s, l) {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function shade(rgb, factor) {
  if (factor <= 1) return rgb.map((c) => clamp255(c * factor));
  const t = Math.min(1, (factor - 1) * 1.8);
  return rgb.map((c) => clamp255(c + (255 - c) * t * 0.55));
}

export const css = (rgb) => `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
export const rgba = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;

/* Palette layout:
   0–19   foliage (5 height bands × 4 depth shades)
   20–31  lights    (4 colours × 3 brightness levels)
   32     name ribbon
   33     silver
   34+    trunk and gifts */
export function buildPalette(themeKey) {
  const colors = new Array(40).fill('rgb(255,255,255)');
  const glows = new Array(40).fill('rgba(255,255,255,0)');
  const stops = THEME_STOPS[themeKey];
  const levels = [0.64, 0.88, 1.08, 1.28];

  for (let band = 0; band < 5; band++) {
    let base;
    if (themeKey === 'rainbow') {
      base = hslToRgb((band / 4) * 300, 0.68, 0.56);
    } else {
      const pos = (band / 4) * (stops.length - 1);
      const i = Math.min(stops.length - 2, Math.floor(pos));
      base = mix(stops[i], stops[i + 1], pos - i);
    }
    for (let s = 0; s < 4; s++) {
      const rgb = shade(base, levels[s]);
      colors[band * 4 + s] = css(rgb);
      glows[band * 4 + s] = rgba(rgb, 0.5);
    }
  }

  for (let c = 0; c < LIGHT_COLORS.length; c++) {
    const levelsForLight = [0.5, 0.78, 1.05];
    for (let s = 0; s < 3; s++) {
      const idx = 20 + c * 3 + s;
      const rgb = shade(LIGHT_COLORS[c], levelsForLight[s]);
      colors[idx] = css(rgb);
      glows[idx] = rgba(rgb, 0.5 + s * 0.16);
    }
  }

  colors[32] = css([246, 211, 138]);
  glows[32] = 'rgba(246,211,138,0.65)';
  colors[33] = css([206, 224, 245]);
  glows[33] = 'rgba(206,224,245,0.4)';
  colors[34] = css([98, 70, 50]);
  glows[34] = 'rgba(98,70,50,0.3)';
  colors[35] = css([214, 84, 96]);
  glows[35] = 'rgba(214,84,96,0.5)';
  colors[36] = css([104, 172, 208]);
  glows[36] = 'rgba(104,172,208,0.5)';
  colors[37] = css([214, 176, 104]);
  glows[37] = 'rgba(214,176,104,0.5)';

  return { colors, glows };
}

/* Returns 0..1 brightness for a bulb at a given time and position. */
export function lightLevel(pattern, t, phase, y, theta) {
  switch (pattern) {
    case 'wave':
      return 0.5 + 0.5 * Math.sin(t * 1.6 - y * 8.5);
    case 'spiral':
      return 0.5 + 0.5 * Math.sin(t * 2.0 + theta * 3.0);
    case 'pulse':
      return 0.5 + 0.5 * Math.sin(t * 1.1);
    case 'cascade': {
      const v = 0.5 + 0.5 * Math.sin(t * 2.4 + y * 16);
      return v * v;
    }
    default:
      return 0.5 + 0.5 * Math.sin(t * 2.1 + phase);
  }
}
