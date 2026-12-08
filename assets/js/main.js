/* Magical Winter — app controller: state, controls, sharing, exports. */

import { TreeRenderer } from './tree.js';
import { WinterScene } from './scene.js';
import { exportTreePNG, downloadBlob } from './export.js';
import { THEMES, ORNAMENT_SETS, LIGHT_PATTERNS, BACKGROUNDS } from './config.js';

const $ = (selector) => document.querySelector(selector);

const stage = $('#stage');
const treeCanvas = $('#tree');
const skyCanvas = $('#sky');
const toastEl = $('#toast');

const tree = new TreeRenderer(treeCanvas);
const scene = new WinterScene(skyCanvas);

const DEFAULTS = {
  name: '',
  theme: 'traditional',
  size: 'medium',
  ornament: 'baubles',
  lights: 'twinkle',
  background: 'midnight',
  speed: 1,
};

const state = { ...DEFAULTS, paused: false };

const isCoarse = window.matchMedia('(pointer: coarse)').matches;
const lowPower = isCoarse || (navigator.hardwareConcurrency || 4) <= 4 || window.innerWidth < 720;
const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const themeSelect = $('#theme');
const ornamentSelect = $('#ornament');
const lightsSelect = $('#lights');
const backgroundSelect = $('#background');
const nameInput = $('#name');
const speedInput = $('#speed');
const speedOutput = $('#speed-out');
const pauseButton = $('#pause');
const pauseText = pauseButton.querySelector('.pause-text');
const pauseIcon = pauseButton.querySelector('.ico-pause');
const playIcon = pauseButton.querySelector('.ico-play');
const aboutDialog = $('#about');

let needsDraw = true;
let toastTimer = 0;

/* ---------- state <-> URL ---------- */

function sanitizeName(value) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .slice(0, 18);
}

function readHash() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw) return;
  const params = new URLSearchParams(raw);
  state.name = sanitizeName(params.get('n') || '');
  if (THEMES[params.get('t')]) state.theme = params.get('t');
  if (ORNAMENT_SETS[params.get('o')]) state.ornament = params.get('o');
  if (LIGHT_PATTERNS[params.get('l')]) state.lights = params.get('l');
  if (BACKGROUNDS[params.get('b')]) state.background = params.get('b');
  if (params.get('s') === 'small' || params.get('s') === 'medium' || params.get('s') === 'large') {
    state.size = params.get('s');
  }
  const speed = Number.parseFloat(params.get('v'));
  if (Number.isFinite(speed)) state.speed = Math.min(2, Math.max(0.3, speed));
}

function hashString() {
  const params = new URLSearchParams();
  if (state.name) params.set('n', state.name);
  if (state.theme !== DEFAULTS.theme) params.set('t', state.theme);
  if (state.ornament !== DEFAULTS.ornament) params.set('o', state.ornament);
  if (state.lights !== DEFAULTS.lights) params.set('l', state.lights);
  if (state.background !== DEFAULTS.background) params.set('b', state.background);
  if (state.size !== DEFAULTS.size) params.set('s', state.size);
  if (Math.abs(state.speed - 1) > 0.001) params.set('v', state.speed.toFixed(1));
  return params.toString();
}

function syncURL() {
  const hash = hashString();
  const url = `${location.pathname}${location.search}${hash ? `#${hash}` : ''}`;
  history.replaceState(null, '', url);
}

/* ---------- UI helpers ---------- */

function toast(message) {
  if (!message) return;
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('is-visible'), 3400);
}

function fillSelect(select, definitions) {
  for (const [key, definition] of Object.entries(definitions)) {
    const option = document.createElement('option');
    option.value = key;
    option.textContent = definition.label;
    select.append(option);
  }
}

function updateTreeLabel() {
  const name = state.name.trim();
  const base = 'An animated three-dimensional ASCII Christmas tree';
  treeCanvas.setAttribute('aria-label', name ? `${base} with the name ${name}` : base);
}

function syncControls() {
  nameInput.value = state.name;
  themeSelect.value = state.theme;
  ornamentSelect.value = state.ornament;
  lightsSelect.value = state.lights;
  backgroundSelect.value = state.background;
  speedInput.value = String(state.speed);
  speedOutput.textContent = `${state.speed.toFixed(1)}×`;
  for (const button of document.querySelectorAll('[data-size]')) {
    button.setAttribute('aria-pressed', String(button.dataset.size === state.size));
  }
}

function pushTreeState() {
  tree.setState({
    name: state.name,
    theme: state.theme,
    size: state.size,
    ornament: state.ornament,
    lights: state.lights,
  });
  scene.setStyle(state.background);
  tree.reduceMotion = prefersReduced;
  scene.reduceMotion = prefersReduced;
  needsDraw = true;
  updateTreeLabel();
}

/* ---------- layout ---------- */

function layout() {
  const rect = stage.getBoundingClientRect();
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (width < 20 || height < 20) return;

  const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.5 : 2);
  tree.maxPoints = lowPower ? 1100 : 2200;
  tree.resize(width, height, dpr);

  scene.lowPower = lowPower;
  scene.resize(width, height, Math.min(dpr, lowPower ? 1.25 : 1.75));

  tree.draw();
  scene.draw();
  needsDraw = false;
}

let resizeQueued = false;
const observer = new ResizeObserver(() => {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => {
    resizeQueued = false;
    layout();
  });
});
observer.observe(stage);

/* ---------- animation loop ---------- */

let lastFrame = performance.now();
let frameDebt = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const raw = (now - lastFrame) / 1000;
  lastFrame = now;
  if (document.hidden) return;
  if (!(raw > 0)) return;

  let dt = Math.min(0.05, raw);
  if (lowPower) {
    frameDebt += dt;
    if (frameDebt < 1 / 42) return;
    dt = Math.min(0.06, frameDebt);
    frameDebt = 0;
  }

  scene.update(dt);
  scene.draw();

  if (!state.paused) {
    tree.update(dt * state.speed);
    tree.draw();
    needsDraw = false;
  } else if (needsDraw) {
    tree.draw();
    needsDraw = false;
  }
}

requestAnimationFrame(tick);

/* ---------- pause / restart ---------- */

function setPaused(paused) {
  state.paused = paused;
  pauseButton.setAttribute('aria-pressed', String(paused));
  pauseText.textContent = paused ? 'Resume' : 'Pause';
  pauseIcon.hidden = paused;
  playIcon.hidden = !paused;
  needsDraw = true;
  lastFrame = performance.now();
}

pauseButton.addEventListener('click', () => {
  setPaused(!state.paused);
  toast(state.paused ? 'Tree paused — still as a snow globe.' : 'Tree resumed.');
});

$('#restart').addEventListener('click', () => {
  if (state.paused) setPaused(false);
  tree.restart();
  needsDraw = true;
  toast('Growing the tree again…');
});

/* ---------- controls ---------- */

nameInput.addEventListener('input', () => {
  state.name = sanitizeName(nameInput.value);
  pushTreeState();
  syncURL();
});

$('#personalize').addEventListener('submit', (event) => {
  event.preventDefault();
  state.name = sanitizeName(nameInput.value);
  nameInput.value = state.name;
  if (state.paused) setPaused(false);
  pushTreeState();
  tree.restart();
  needsDraw = true;
  syncURL();
  toast(state.name ? `A tree grown for ${state.name}.` : 'A tree grown for everyone.');
});

themeSelect.addEventListener('change', () => {
  state.theme = themeSelect.value;
  pushTreeState();
  syncURL();
});

ornamentSelect.addEventListener('change', () => {
  state.ornament = ornamentSelect.value;
  pushTreeState();
  syncURL();
});

lightsSelect.addEventListener('change', () => {
  state.lights = lightsSelect.value;
  pushTreeState();
  syncURL();
});

backgroundSelect.addEventListener('change', () => {
  state.background = backgroundSelect.value;
  pushTreeState();
  syncURL();
});

for (const button of document.querySelectorAll('[data-size]')) {
  button.addEventListener('click', () => {
    const size = button.dataset.size;
    if (!size || size === state.size) return;
    state.size = size;
    for (const other of document.querySelectorAll('[data-size]')) {
      other.setAttribute('aria-pressed', String(other.dataset.size === size));
    }
    pushTreeState();
    layout();
    syncURL();
  });
}

speedInput.addEventListener('input', () => {
  const value = Number.parseFloat(speedInput.value);
  state.speed = Number.isFinite(value) ? Math.min(2, Math.max(0.3, value)) : 1;
  speedOutput.textContent = `${state.speed.toFixed(1)}×`;
  syncURL();
});

/* ---------- export, copy, share ---------- */

function fileName() {
  const slug = state.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `magical-winter${slug ? `-${slug}` : ''}.png`;
}

$('#download').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  toast('Rendering a high-resolution tree…');
  try {
    const blob = await exportTreePNG(state);
    downloadBlob(blob, fileName());
    toast('Saved. Your tree is ready to send.');
  } catch (error) {
    console.error(error);
    toast('This browser could not create the image. Try Copy ASCII instead.');
  } finally {
    button.disabled = false;
    needsDraw = true;
  }
});

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.left = '-9999px';
  document.body.append(helper);
  helper.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (error) {
    ok = false;
  }
  helper.remove();
  return ok;
}

$('#copy').addEventListener('click', async () => {
  try {
    const ok = await copyText(tree.ascii());
    toast(ok ? 'ASCII copied — paste it into any monospace chat.' : 'Copying was blocked. Select the page text instead.');
  } catch (error) {
    console.error(error);
    toast('Copying was blocked by the browser.');
  }
  needsDraw = true;
});

async function shareTree() {
  const hash = hashString();
  const url = `${location.origin}${location.pathname}${location.search}${hash ? `#${hash}` : ''}`;
  syncURL();
  try {
    const ok = await copyText(url);
    toast(ok ? 'Link copied — send someone a tree.' : 'Your link is in the address bar, ready to copy.');
  } catch (error) {
    console.error(error);
    toast('Your link is in the address bar, ready to copy.');
  }
}

$('#share').addEventListener('click', shareTree);
$('#share-top').addEventListener('click', shareTree);

/* ---------- fullscreen ---------- */

$('#fullscreen').addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) await stage.requestFullscreen();
    else await document.exitFullscreen();
  } catch (error) {
    toast('Fullscreen is not available in this browser.');
  }
});

document.addEventListener('fullscreenchange', () => {
  requestAnimationFrame(layout);
});

/* ---------- about ---------- */

$('#about-open').addEventListener('click', () => aboutDialog.showModal());
$('#about-close').addEventListener('click', () => aboutDialog.close());
aboutDialog.addEventListener('click', (event) => {
  if (event.target === aboutDialog) aboutDialog.close();
});

/* ---------- boot ---------- */

fillSelect(themeSelect, THEMES);
fillSelect(ornamentSelect, ORNAMENT_SETS);
fillSelect(lightsSelect, LIGHT_PATTERNS);
fillSelect(backgroundSelect, BACKGROUNDS);

readHash();
pushTreeState();
syncControls();
updateTreeLabel();
$('#year').textContent = String(new Date().getFullYear());

tree.build = prefersReduced ? 1 : 0;
layout();

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    layout();
    needsDraw = true;
  });
}

window.addEventListener('hashchange', () => {
  const previous = JSON.stringify(state);
  readHash();
  if (previous === JSON.stringify(state)) return;
  pushTreeState();
  syncControls();
  syncURL();
});
