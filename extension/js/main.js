import {
  WIDGET_IDS,
  downloadBackup,
  getLastSync,
  hasSyncPermission,
  loadBackgroundImage,
  store,
  syncNow,
} from './storage.js';
import { mount as mountClockWeather } from './widgets/clock.js';
import { mount as mountSearch } from './widgets/search.js';
import { mount as mountAi } from './widgets/ai.js';
import { mount as mountNotes } from './widgets/notes.js';
import { mount as mountTasks } from './widgets/tasks.js';
import { mount as mountLinks } from './widgets/links.js';
import { initSettings } from './widgets/settings.js';

// Виджеты без projects (данные остаются в storage, но UI не рендерится)
const WIDGETS = {
  clock: { title: 'Часы', mount: mountClockWeather, column: 'left' },
  weather: { title: 'Погода', mount: null, column: 'left' }, // встроена в clock
  search: { title: 'Поиск', mount: mountSearch, column: 'center' },
  ai: { title: 'ИИ-поиск', mount: mountAi, column: 'center' },
  notes: { title: 'Заметки', mount: mountNotes, column: 'center' },
  tasks: { title: 'Задачи', mount: mountTasks, column: 'center' },
  links: { title: 'Быстрые ссылки', mount: mountLinks, column: 'right' },
};

const colLeft = document.getElementById('colLeft');
const colCenter = document.getElementById('colCenter');
const colRight = document.getElementById('colRight');
const toastEl = document.getElementById('toast');
const backupBanner = document.getElementById('backupBanner');
const footSync = document.getElementById('footSync');
const bgImageEl = document.getElementById('bgImage');

let settingsApi = null;
let mounted = [];
let layoutSignature = '';
let toastTimer = null;
let bgUrl = null;
let bgLoadedName = null;
let bgToken = 0;

const ctx = {
  toast,
  openSettings: () => settingsApi?.open(),
  refreshBackground: () => applyBackground(),
};

function hexToRgb(hex) {
  const value = String(hex || '').replace('#', '');
  const num = Number.parseInt(value, 16);
  if (!Number.isFinite(num) || value.length !== 6) return '143, 180, 255';
  return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
}

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3400);
}

function applyAppearance() {
  const settings = store.state.settings;
  const root = document.documentElement;
  root.style.setProperty('--radius', `${settings.radius}px`);
  root.style.setProperty('--accent', settings.accent);
  root.style.setProperty('--accent-2', settings.accent2);
  root.style.setProperty('--accent-rgb', hexToRgb(settings.accent));
  root.style.setProperty('--accent-2-rgb', hexToRgb(settings.accent2));
  root.style.setProperty('--glass-alpha', String(settings.glassOpacity / 100));
  root.style.setProperty('--bg-solid', settings.background.color);
  document.body.dataset.bg = settings.background.type;
}

async function applyBackground() {
  const token = ++bgToken;
  const background = store.state.settings.background;

  if (background.type !== 'image' || !background.imageName) {
    if (bgUrl) { URL.revokeObjectURL(bgUrl); bgUrl = null; }
    bgLoadedName = null;
    bgImageEl.style.backgroundImage = '';
    return;
  }
  if (bgLoadedName === background.imageName && bgUrl) return;

  try {
    const blob = await loadBackgroundImage();
    if (token !== bgToken || !blob) return;
    if (bgUrl) URL.revokeObjectURL(bgUrl);
    bgUrl = URL.createObjectURL(blob);
    bgLoadedName = background.imageName;
    bgImageEl.style.backgroundImage = `url("${bgUrl}")`;
  } catch (error) {
    console.warn('Glass Start: не удалось загрузить фон', error);
  }
}

function currentLayoutSignature() {
  const settings = store.state.settings;
  return JSON.stringify([settings.order, settings.widgets]);
}

function getColumnEl(column) {
  return column === 'left' ? colLeft : column === 'center' ? colCenter : colRight;
}

function renderGrid() {
  for (const item of mounted) {
    try { item.destroy?.(); } catch (error) { console.error('Glass Start: ошибка при выключении виджета', error); }
  }
  mounted = [];
  colLeft.replaceChildren();
  colCenter.replaceChildren();
  colRight.replaceChildren();

  const settings = store.state.settings;
  const order = settings.order.filter((id) => WIDGET_IDS.includes(id));
  const visible = order.filter((id) => settings.widgets[id]);

  visible.forEach((id) => {
    const definition = WIDGETS[id];
    if (!definition || !definition.mount) return;

    const columnEl = getColumnEl(definition.column);
    if (!columnEl) return;

    const card = document.createElement('section');
    card.className = 'card widget';
    card.dataset.widget = id;
    columnEl.append(card);

    const destroy = definition.mount(card, ctx);
    mounted.push({ id, destroy: typeof destroy === 'function' ? destroy : null });
  });

  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'card';
    empty.style.gridColumn = '1 / -1';
    const text = document.createElement('p');
    text.className = 'empty';
    text.textContent = 'Все виджеты выключены. Включите нужные в настройках.';
    const button = document.createElement('button');
    button.className = 'btn btn-primary';
    button.type = 'button';
    button.textContent = 'Открыть настройки';
    button.addEventListener('click', () => settingsApi?.open());
    empty.append(text, button);
    colCenter.append(empty);
  }

  layoutSignature = currentLayoutSignature();
}

function updateFoot() {
  const last = getLastSync();
  if (!last.at) { footSync.textContent = ''; footSync.title = ''; return; }
  const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(last.at));
  footSync.textContent = last.ok ? `синхронизация: ок · ${time}` : 'синхронизация: ошибка';
  footSync.title = last.message || '';
}

async function syncOnOpen() {
  const config = store.state.settings.sync;
  if (!config.enabled || !config.url) return;

  const permitted = await hasSyncPermission(config.url);
  if (!permitted) {
    footSync.textContent = 'синхронизация: нужно разрешение';
    footSync.title = 'Откройте настройки и включите синхронизацию заново, чтобы выдать разрешение';
    return;
  }

  footSync.textContent = 'синхронизация…';
  const result = await syncNow({ silent: true });
  if (result && result.ok === false) {
    footSync.textContent = 'синхронизация: ошибка';
    footSync.title = result.message || '';
  } else { updateFoot(); }
}

async function boot() {
  await store.load();
  applyAppearance();
  await applyBackground();
  renderGrid();
  updateFoot();
  checkBackupBanner();

  settingsApi = initSettings(ctx);

  document.getElementById('openSettings').addEventListener('click', () => settingsApi.open());
  document.getElementById('backupNow').addEventListener('click', async () => {
    try { await downloadBackup(); backupBanner.hidden = true; toast('Резервная копия скачана'); }
    catch (error) { toast(`Не удалось скачать бэкап: ${error.message}`); }
  });
  document.getElementById('backupLater').addEventListener('click', async () => {
    backupBanner.hidden = true;
    try { await store.updateSettings({ backupSnoozedAt: new Date().toISOString() }, { source: 'backup' }); }
    catch { /* игнор */ }
  });

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === ',') { event.preventDefault(); settingsApi.open(); }
  });

  window.addEventListener('glassstart:sync-status', updateFoot);

  store.subscribe((reason, detail) => {
    if (reason === 'sync-adopt' || reason === 'import') {
      applyAppearance(); applyBackground(); renderGrid(); checkBackupBanner(); updateFoot(); return;
    }
    if (detail.source === 'settings' || reason === 'load') {
      applyAppearance(); applyBackground();
      const signature = currentLayoutSignature();
      if (signature !== layoutSignature) renderGrid();
    }
    if (detail.source === 'backup' || detail.source === 'settings') checkBackupBanner();
    updateFoot();
  });

  setInterval(updateFoot, 60000);
  syncOnOpen();
}

function checkBackupBanner() {
  const settings = store.state.settings;
  const week = 7 * 24 * 60 * 60 * 1000;
  const last = Date.parse(settings.lastBackupAt || 0) || 0;
  const snoozed = Date.parse(settings.backupSnoozedAt || 0) || 0;
  const created = Date.parse(store.state.createdAt || 0) || Date.now();
  const since = Math.max(last, snoozed, created);
  backupBanner.hidden = Date.now() - since < week;
}

boot().catch((error) => {
  console.error('Glass Start: ошибка запуска', error);
  toast(`Не удалось запустить страницу: ${error.message}`);
});