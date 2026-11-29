import {
  WIDGET_IDS,
  downloadBackup,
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
const bgImageEl = document.getElementById('bgImage');
const bgVideoEl = document.getElementById('bgVideo');

let settingsApi = null;
let mounted = [];
let layoutSignature = '';
let toastTimer = null;
let bgUrl = null;
let bgLoadedKey = null;
let bgToken = 0;

const ctx = {
  toast,
  confirm: confirmDialog,
  openSettings: () => settingsApi?.open(),
  refreshBackground: () => applyBackground(),
};

function hexToRgb(hex) {
  const value = String(hex || '').replace('#', '');
  const num = Number.parseInt(value, 16);
  if (!Number.isFinite(num) || value.length !== 6) return '143, 180, 255';
  return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
}

function hideToast() {
  clearTimeout(toastTimer);
  toastEl.classList.remove('is-visible', 'has-action');
}

function toast(message, options = {}) {
  clearTimeout(toastTimer);
  toastEl.replaceChildren();

  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = message;
  toastEl.append(text);

  if (options.action && typeof options.onAction === 'function') {
    const action = document.createElement('button');
    action.type = 'button';
    action.className = 'toast-action';
    action.textContent = options.action;
    action.addEventListener('click', () => {
      hideToast();
      try { options.onAction(); } catch (error) { console.error('Glass Start: действие тоста', error); }
    });
    toastEl.append(action);
    toastEl.classList.add('has-action');
  }

  toastEl.classList.add('is-visible');
  toastTimer = setTimeout(hideToast, options.duration || 4200);
}

function confirmDialog(message, options = {}) {
  const title = options.title || 'Подтвердите действие';
  const okText = options.okText || 'Продолжить';
  const cancelText = options.cancelText || 'Отмена';

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" aria-describedby="confirmText">
        <header class="modal-head"><h3 id="confirmTitle"></h3></header>
        <div class="modal-body"><p class="confirm-text" id="confirmText"></p></div>
        <footer class="modal-foot">
          <button class="btn btn-ghost" type="button" data-cancel></button>
          <button class="btn btn-primary" type="button" data-ok></button>
        </footer>
      </div>`;

    overlay.querySelector('#confirmTitle').textContent = title;
    overlay.querySelector('#confirmText').textContent = message;
    const cancel = overlay.querySelector('[data-cancel]');
    const ok = overlay.querySelector('[data-ok]');
    cancel.textContent = cancelText;
    ok.textContent = okText;
    if (options.danger) ok.classList.add('btn-danger');

    let done = false;
    const close = (value) => {
      if (done) return;
      done = true;
      overlay.classList.remove('is-open');
      document.removeEventListener('keydown', onKey, true);
      setTimeout(() => overlay.remove(), 180);
      resolve(value);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); close(false); }
    };

    cancel.addEventListener('click', () => close(false));
    ok.addEventListener('click', () => close(true));
    overlay.addEventListener('click', (event) => { if (event.target === overlay) close(false); });
    document.addEventListener('keydown', onKey, true);

    document.body.append(overlay);
    requestAnimationFrame(() => {
      overlay.classList.add('is-open');
      ok.focus();
    });
  });
}
 
// Non-blocking message to background script (fire-and-forget)
function sendToBackground(message) {
  try {
    chrome.runtime.sendMessage(message);
  } catch (e) {
    // Ignore - background might not be ready
  }
}
 
function applyAppearance() {
  const settings = store.state.settings;
  const root = document.documentElement;
  root.style.setProperty('--radius', `${settings.radius}px`);
  root.style.setProperty('--accent', settings.accent);
  root.style.setProperty('--accent-2', settings.accent2);
  root.style.setProperty('--accent-rgb', hexToRgb(settings.accent));
  root.style.setProperty('--accent-2-rgb', hexToRgb(settings.accent2));
  root.style.setProperty('--panel-alpha', String(settings.panelOpacity / 100));
  root.style.setProperty('--panel-blur', `${settings.panelBlur}px`);
  root.style.setProperty('--glass-alpha', String(settings.panelOpacity / 100));
  root.style.setProperty('--bg-solid', settings.background.color);
  document.body.dataset.bg = settings.background.type;
}

function clearBackground() {
  if (bgUrl) { URL.revokeObjectURL(bgUrl); bgUrl = null; }
  bgLoadedKey = null;
  bgImageEl.style.backgroundImage = '';
  bgVideoEl.pause();
  bgVideoEl.removeAttribute('src');
  bgVideoEl.load();
  bgVideoEl.hidden = true;
}

async function applyBackground() {
  const token = ++bgToken;
  const background = store.state.settings.background;
  const wantsFile = (background.type === 'image' || background.type === 'video') && background.imageName;

  if (!wantsFile) {
    clearBackground();
    return;
  }

  const key = `${background.type}:${background.imageName}`;
  if (bgLoadedKey === key && bgUrl) {
    if (background.type === 'video') {
      bgVideoEl.hidden = false;
      bgVideoEl.play().catch(() => {});
    }
    return;
  }

  try {
    const blob = await loadBackgroundImage();
    if (token !== bgToken || !blob) return;
    if (bgUrl) URL.revokeObjectURL(bgUrl);
    bgUrl = URL.createObjectURL(blob);
    bgLoadedKey = key;

    const isVideo = background.type === 'video' || String(blob.type || '').startsWith('video/');
    if (isVideo) {
      bgImageEl.style.backgroundImage = '';
      bgVideoEl.src = bgUrl;
      bgVideoEl.hidden = false;
      bgVideoEl.play().catch(() => {});
    } else {
      bgVideoEl.pause();
      bgVideoEl.removeAttribute('src');
      bgVideoEl.load();
      bgVideoEl.hidden = true;
      bgImageEl.style.backgroundImage = `url("${bgUrl}")`;
    }
  } catch (error) {
    console.warn('Glass Start: не удалось загрузить фон', error);
  }
}

function currentLayoutSignature() {
  const settings = store.state.settings;
  return JSON.stringify([settings.order, settings.widgets, settings.columns]);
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

    const columnEl = getColumnEl(settings.columns[id] || definition.column);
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
    text.textContent = 'Все панели выключены. Включите нужные в настройках.';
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

async function syncOnOpen() {
  const config = store.state.settings.sync;
  if (!config.enabled || !config.url) return;

  const permitted = await hasSyncPermission(config.url);
  if (!permitted) return;

  try {
    const result = await syncNow({ silent: true });
    if (result && result.ok === false) console.warn('Glass Start: синхронизация', result.message);
  } catch (error) {
    console.warn('Glass Start: синхронизация не удалась', error);
  }
}
 
let isBooting = false;
 
async function boot() {
  if (isBooting) {
    console.log('[Glass Start] boot() already running, skipping');
    return;
  }
  isBooting = true;
  console.log('[Glass Start] boot() started');
 
  try {
    await store.load();
    console.log('[Glass Start] store loaded, disabled:', store.state.settings?.disabled);
  } catch (e) {
    console.error('[Glass Start] store.load() failed:', e);
  }
 
  // If disabled, navigate to native newtab ONLY if we're on the extension page
  const isExtensionPage = location.protocol === 'chrome-extension:';
  if (store.state.settings?.disabled && isExtensionPage) {
    console.log('[Glass Start] disabled=true, navigating to chrome://newtab/');
    sendToBackground('goto-default-newtab');
    setTimeout(() => {
      try { window.location.replace('chrome://newtab/'); } catch {}
    }, 300);
    isBooting = false;
    return;
  }
 
  // If somehow disabled but not on extension page, force enable
  if (store.state.settings?.disabled && !isExtensionPage) {
    console.log('[Glass Start] disabled=true but not on extension page, forcing enable');
    try { await store.updateSettings({ disabled: false }, { source: 'toggle' }); } catch {}
  }
 
  try { applyAppearance(); console.log('[Glass Start] appearance applied'); } catch (e) { console.error('[Glass Start] applyAppearance failed:', e); }
  try { await applyBackground(); console.log('[Glass Start] background applied'); } catch (e) { console.error('[Glass Start] applyBackground failed:', e); }
  try { renderGrid(); console.log('[Glass Start] grid rendered'); } catch (e) { console.error('[Glass Start] renderGrid failed:', e); }
  try { checkBackupBanner(); console.log('[Glass Start] backup banner checked'); } catch (e) { console.error('[Glass Start] checkBackupBanner failed:', e); }
 
  try {
    settingsApi = initSettings(ctx);
    console.log('[Glass Start] settings initialized');
  } catch (e) {
    console.error('[Glass Start] initSettings failed:', e);
  }
 
  // Settings button
  try {
    const settingsBtn = document.getElementById('openSettings');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', () => settingsApi?.open());
      console.log('[Glass Start] settings button bound');
    } else {
      console.warn('[Glass Start] openSettings button not found');
    }
  } catch (e) { console.error('[Glass Start] settings button bind failed:', e); }
 
  // Default tab toggle button
  try {
    const defaultTabBtn = document.getElementById('openDefaultTab');
    function updateDefaultTabBtn() {
      const disabled = store.state.settings?.disabled;
      if (!defaultTabBtn) return;
      defaultTabBtn.setAttribute('aria-label', disabled ? 'Включить Glass Start' : 'Стандартная новая вкладка Brave');
      defaultTabBtn.title = disabled ? 'Включить Glass Start' : 'Стандартная новая вкладка Brave';
      defaultTabBtn.innerHTML = disabled
        ? `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>`
        : `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"></rect><path d="M8 21h8M12 17v4"></path></svg>`;
    }
    if (defaultTabBtn) {
      updateDefaultTabBtn();
      defaultTabBtn.addEventListener('click', async () => {
        try {
          const next = !store.state.settings?.disabled;
          await store.updateSettings({ disabled: next }, { source: 'toggle' });
          updateDefaultTabBtn();
          if (next) {
            sendToBackground('goto-default-newtab');
            setTimeout(() => { try { window.location.replace('chrome://newtab/'); } catch {} }, 300);
          } else {
            sendToBackground('reload-this-tab');
            setTimeout(() => { try { window.location.reload(); } catch {} }, 300);
          }
        } catch (e) { console.error('[Glass Start] toggle click failed:', e); }
      });
      console.log('[Glass Start] default tab button bound');
    } else {
      console.warn('[Glass Start] openDefaultTab button not found');
    }
  } catch (e) { console.error('[Glass Start] default tab button setup failed:', e); }
 
  // Backup buttons
  try {
    const backupNow = document.getElementById('backupNow');
    const backupLater = document.getElementById('backupLater');
    if (backupNow) backupNow.addEventListener('click', async () => {
      try { await downloadBackup(); backupBanner.hidden = true; toast('Резервная копия скачана'); }
      catch (error) { toast(`Не удалось скачать бэкап: ${error.message}`); }
    });
    if (backupLater) backupLater.addEventListener('click', async () => {
      backupBanner.hidden = true;
      try { await store.updateSettings({ backupSnoozedAt: new Date().toISOString() }, { source: 'backup' }); }
      catch { /* игнор */ }
    });
    console.log('[Glass Start] backup buttons bound');
  } catch (e) { console.error('[Glass Start] backup buttons failed:', e); }
 
  // Ctrl+, for settings
  try {
    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === ',') { event.preventDefault(); settingsApi?.open(); }
    });
    console.log('[Glass Start] keydown listener added');
  } catch (e) { console.error('[Glass Start] keydown listener failed:', e); }
 
  // Store subscription
  try {
    store.subscribe((reason, detail) => {
      try {
        if (reason === 'sync-adopt' || reason === 'import') {
          applyAppearance(); applyBackground(); renderGrid(); checkBackupBanner(); return;
        }
        if (detail.source === 'settings' || reason === 'load') {
          applyAppearance(); applyBackground();
          const signature = currentLayoutSignature();
          if (signature !== layoutSignature) renderGrid();
        }
        if (detail.source === 'backup' || detail.source === 'settings') checkBackupBanner();
      } catch (e) { console.error('[Glass Start] store subscription error:', e); }
    });
    console.log('[Glass Start] store subscription added');
  } catch (e) { console.error('[Glass Start] store subscribe failed:', e); }
 
  console.log('[Glass Start] boot() completed');
  isBooting = false;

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
  isBooting = false;
  toast(`Не удалось запустить страницу: ${error.message}`);
});
