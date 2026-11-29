(() => {
  'use strict';

  const STORAGE_KEY = 'glassstart-theme-toolbar';
  const DEFAULT_RGB = [22, 26, 38];

  const BASE_COLORS = {
    frame: [10, 12, 18],
    frame_inactive: [10, 12, 18],
    tab_text: [233, 237, 246],
    tab_background_text: [166, 176, 193],
    tab_text_inactive: [148, 158, 176],
    tab_background_text_inactive: [120, 130, 148],
    bookmark_text: [205, 213, 227],
    ntp_background: [7, 8, 12],
    ntp_text: [233, 237, 246],
    omnibox_background: [22, 26, 35],
    omnibox_text: [233, 237, 246],
    toolbar_button_icon: [205, 213, 227],
  };

  const $ = (id) => document.getElementById(id);
  const colorInput = $('colorInput');
  const lightInput = $('lightInput');
  const versionInput = $('versionInput');
  const rgbOut = $('rgbOut');
  const lightOut = $('lightOut');
  const jsonOut = $('jsonOut');
  const statusEl = $('status');
  const pvBar = $('pvBar');
  const pvActive = $('pvActive');

  let rgb = loadRgb();
  let statusTimer = null;

  function clamp(n) { return Math.max(0, Math.min(255, Math.round(n))); }

  function loadRgb() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (Array.isArray(raw) && raw.length === 3 && raw.every((n) => Number.isFinite(n))) return raw.map(clamp);
    } catch { /* ignore */ }
    return DEFAULT_RGB.slice();
  }

  function saveRgb() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(rgb)); } catch { /* ignore */ }
  }

  function rgbToHex([r, g, b]) {
    return '#' + [r, g, b].map((n) => clamp(n).toString(16).padStart(2, '0')).join('');
  }

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgbToHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }

  function hslToRgb([h, s, l]) {
    if (s === 0) { const v = clamp(l * 255); return [v, v, v]; }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const f = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [clamp(f(h + 1 / 3) * 255), clamp(f(h) * 255), clamp(f(h - 1 / 3) * 255)];
  }

  function buildManifest() {
    const version = (versionInput.value || '1.0.0').trim();
    const manifest = {
      manifest_version: 3,
      name: 'Glass Start Theme',
      version,
      description: 'Тёмная стеклянная тема в палитре Glass Start: графит, холодный серо-голубой и тёплый оранжевый акцент.',
      theme: {
        colors: {
          frame: BASE_COLORS.frame,
          frame_inactive: BASE_COLORS.frame_inactive,
          toolbar: rgb,
          tab_text: BASE_COLORS.tab_text,
          tab_background_text: BASE_COLORS.tab_background_text,
          tab_text_inactive: BASE_COLORS.tab_text_inactive,
          tab_background_text_inactive: BASE_COLORS.tab_background_text_inactive,
          bookmark_text: BASE_COLORS.bookmark_text,
          ntp_background: BASE_COLORS.ntp_background,
          ntp_text: BASE_COLORS.ntp_text,
          omnibox_background: BASE_COLORS.omnibox_background,
          omnibox_text: BASE_COLORS.omnibox_text,
          toolbar_button_icon: BASE_COLORS.toolbar_button_icon,
        },
        properties: { ntp_logo_alternate: 1 },
      },
    };
    return formatManifest(manifest);
  }

  function formatManifest(m) {
    const colors = m.theme.colors;
    const lines = Object.entries(colors).map(([key, value], i, arr) => {
      const comma = i < arr.length - 1 ? ',' : '';
      return `      ${JSON.stringify(key)}: [${value.join(', ')}]${comma}`;
    });
    return [
      '{',
      `  "manifest_version": ${m.manifest_version},`,
      `  "name": ${JSON.stringify(m.name)},`,
      `  "version": ${JSON.stringify(m.version)},`,
      `  "description": ${JSON.stringify(m.description)},`,
      '  "theme": {',
      '    "colors": {',
      ...lines,
      '    },',
      '    "properties": {',
      '      "ntp_logo_alternate": 1',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n');
  }

  function render({ fromLight = false } = {}) {
    const hex = rgbToHex(rgb);
    if (!fromLight) lightInput.value = String(Math.round(rgbToHsl(rgb)[2] * 1000) / 10);
    colorInput.value = hex;
    rgbOut.textContent = `[${rgb.join(', ')}]`;
    lightOut.textContent = `${lightInput.value}%`;
    pvBar.style.background = hex;
    pvActive.style.background = hex;
    jsonOut.value = buildManifest();
  }

  function setRgb(next, options) {
    rgb = next.map(clamp);
    saveRgb();
    render(options);
  }

  function flash(message) {
    clearTimeout(statusTimer);
    statusEl.textContent = message;
    statusTimer = setTimeout(() => { statusEl.textContent = ''; }, 3000);
  }

  colorInput.addEventListener('input', () => {
    const next = hexToRgb(colorInput.value);
    if (next) setRgb(next);
  });

  lightInput.addEventListener('input', () => {
    const [h, s] = rgbToHsl(rgb);
    setRgb(hslToRgb([h, s, Number(lightInput.value) / 100]), { fromLight: true });
  });

  versionInput.addEventListener('input', () => { jsonOut.value = buildManifest(); });

  document.querySelectorAll('[data-rgb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setRgb(btn.dataset.rgb.split(',').map(Number));
    });
  });

  $('copyBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(jsonOut.value);
      flash('Скопировано');
    } catch {
      jsonOut.select();
      flash('Не удалось скопировать автоматически — текст выделен, нажмите Ctrl+C');
    }
  });

  $('downloadBtn').addEventListener('click', () => {
    const blob = new Blob([jsonOut.value], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'manifest.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash('Файл скачан');
  });

  render();
})();
