/**
 * storage.js — единая точка работы с данными Glass Start.
 *
 * Всё состояние лежит в chrome.storage.local под ключом "glassstart".
 * chrome.storage.sync намеренно не используется: маленькая квота и
 * ненадёжная работа в Brave. Синхронизация — только по HTTPS (опционально).
 */

export const WIDGET_IDS = [
  'clock',
  'weather',
  'search',
  'ai',
  'notes',
  'tasks',
  'links',
];

const KEY = 'glassstart';
const WEATHER_KEY = 'glassstart-weather';
const SCHEMA_VERSION = 1;
const HISTORY_LIMIT = 20;

const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export const DEFAULT_SETTINGS = {
  widgets: {
    clock: true,
    weather: true,
    search: true,
    ai: true,
    notes: true,
    tasks: true,
    links: true,
  },
  order: [...WIDGET_IDS],
  city: 'Ярославль',
  clock24: true,
  showSeconds: false,
  searchEngine: 'default',
  radius: 8,
  glassOpacity: 5,
  accent: '#8fb4ff',
  accent2: '#ffa94d',
  background: { type: 'gradient', color: '#0b0e15', imageName: '' },
  ai: {
    apiEnabled: false,
    provider: 'chatgpt',
    openaiKey: '',
    perplexityKey: '',
    openaiModel: 'gpt-5-mini',
    perplexityModel: 'sonar',
    // Leo (локальная модель через Ollama / OpenAI-совместимый endpoint)
    leoEndpoint: 'http://localhost:11434/v1/chat/completions',
    leoModel: 'llama3.1:8b',
  },
  sync: { enabled: false, url: '', token: '' },
  lastBackupAt: null,
  backupSnoozedAt: null,
};

function defaultState() {
  const now = new Date().toISOString();
  return {
    version: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    settings: structuredClone(DEFAULT_SETTINGS),
    links: [
      { id: uid(), title: 'GitHub', url: 'https://github.com' },
      { id: uid(), title: 'YouTube', url: 'https://www.youtube.com' },
      { id: uid(), title: 'Gmail', url: 'https://mail.google.com' },
      { id: uid(), title: 'Хабр', url: 'https://habr.com' },
      { id: uid(), title: 'Brave', url: 'https://brave.com' },
      { id: uid(), title: 'ChatGPT', url: 'https://chatgpt.com' },
    ],
    notes: [
      {
        id: uid(),
        title: 'Добро пожаловать',
        body: [
          '# Glass Start',
          '',
          'Это локальная страница новой вкладки. Данные хранятся только в браузере.',
          '',
          '- **/** — фокус в поле поиска',
          '- **Ctrl + ,** — настройки',
          '- **Esc** — закрыть настройки',
          '',
          '## Markdown',
          '',
          'Поддерживаются заголовки, списки и **жирный** текст.',
          '',
          '- погода: Open-Meteo, без ключа',
          '- ИИ: ссылка или собственный API-ключ',
          '- бэкап: экспорт JSON в настройках',
        ].join('\n'),
        updatedAt: now,
      },
    ],
    tasks: [
      { id: uid(), text: 'Настроить погоду и город', done: false, priority: 2, createdAt: now },
      { id: uid(), text: 'Добавить свои быстрые ссылки', done: false, priority: 1, createdAt: now },
      { id: uid(), text: 'Сделать резервную копию', done: false, priority: 3, createdAt: now },
    ],
    projects: [
      {
        id: uid(),
        title: 'Диссертация',
        collapsed: false,
        links: [
          { id: uid(), title: 'Google Scholar', url: 'https://scholar.google.com' },
          { id: uid(), title: 'Scopus', url: 'https://www.scopus.com' },
          { id: uid(), title: 'eLibrary', url: 'https://www.elibrary.ru' },
          { id: uid(), title: 'Overleaf', url: 'https://www.overleaf.com' },
        ],
      },
      {
        id: uid(),
        title: 'Binder Jetting',
        collapsed: true,
        links: [
          {
            id: uid(),
            title: 'Поиск статей',
            url: 'https://scholar.google.com/scholar?q=binder+jetting',
          },
          { id: uid(), title: 'ScienceDirect', url: 'https://www.sciencedirect.com' },
          { id: uid(), title: 'ResearchGate', url: 'https://www.researchgate.net' },
        ],
      },
      {
        id: uid(),
        title: '3D-печать и Klipper',
        collapsed: true,
        links: [
          { id: uid(), title: 'Документация Klipper', url: 'https://www.klipper3d.org' },
          { id: uid(), title: 'OrcaSlicer', url: 'https://github.com/SoftFever/OrcaSlicer' },
          { id: uid(), title: 'Printables', url: 'https://www.printables.com' },
          { id: uid(), title: 'r/klippers', url: 'https://www.reddit.com/r/klippers/' },
        ],
      },
      {
        id: uid(),
        title: 'Домашний сервер',
        collapsed: true,
        links: [
          { id: uid(), title: 'Proxmox', url: 'https://www.proxmox.com' },
          { id: uid(), title: 'Home Assistant', url: 'https://www.home-assistant.io' },
          { id: uid(), title: 'TrueNAS', url: 'https://www.truenas.com' },
          { id: uid(), title: 'Grafana', url: 'https://grafana.com' },
        ],
      },
    ],
    aiHistory: [],
  };
}

/* ---------- Вспомогательные функции ---------- */

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Глубокое слияние: объекты сливаются, массивы и примитивы заменяются. */
export function deepMerge(base, patch) {
  if (!isPlainObject(patch)) return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    out[key] = isPlainObject(value) && isPlainObject(base?.[key])
      ? deepMerge(base[key], value)
      : Array.isArray(value)
        ? [...value]
        : value;
  }
  return out;
}

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function normalizeSettings(raw) {
  const settings = deepMerge(structuredClone(DEFAULT_SETTINGS), raw || {});
  settings.city = typeof settings.city === 'string' && settings.city.trim()
    ? settings.city.trim().slice(0, 80)
    : DEFAULT_SETTINGS.city;
  settings.radius = Math.round(clampNumber(settings.radius, 4, 16, 8));
  settings.glassOpacity = Math.round(clampNumber(settings.glassOpacity, 2, 20, 6));
  settings.clock24 = Boolean(settings.clock24);
  settings.showSeconds = Boolean(settings.showSeconds);
  settings.accent = /^#[0-9a-f]{6}$/i.test(settings.accent) ? settings.accent : DEFAULT_SETTINGS.accent;
  settings.accent2 = /^#[0-9a-f]{6}$/i.test(settings.accent2) ? settings.accent2 : DEFAULT_SETTINGS.accent2;

  settings.background = deepMerge(DEFAULT_SETTINGS.background, settings.background || {});
  if (!['gradient', 'solid', 'image'].includes(settings.background.type)) {
    settings.background.type = 'gradient';
  }
  settings.background.color = /^#[0-9a-f]{6}$/i.test(settings.background.color)
    ? settings.background.color
    : DEFAULT_SETTINGS.background.color;
  settings.background.imageName = typeof settings.background.imageName === 'string'
    ? settings.background.imageName
    : '';

  const order = Array.isArray(settings.order)
    ? settings.order.filter((id, index, arr) => WIDGET_IDS.includes(id) && arr.indexOf(id) === index)
    : [];
  settings.order = [...order, ...WIDGET_IDS.filter((id) => !order.includes(id))];

  if (!isPlainObject(settings.widgets)) {
    settings.widgets = structuredClone(DEFAULT_SETTINGS.widgets);
  }
  for (const id of WIDGET_IDS) {
    if (typeof settings.widgets[id] !== 'boolean') settings.widgets[id] = true;
  }

  if (!['default', 'google', 'duckduckgo', 'yandex'].includes(settings.searchEngine)) {
    settings.searchEngine = 'default';
  }

  settings.ai = deepMerge(DEFAULT_SETTINGS.ai, settings.ai || {});
  settings.ai.provider = settings.ai.provider === 'perplexity' ? 'perplexity' : 'chatgpt';
  settings.ai.apiEnabled = Boolean(settings.ai.apiEnabled);
  settings.ai.openaiKey = String(settings.ai.openaiKey || '').trim();
  settings.ai.perplexityKey = String(settings.ai.perplexityKey || '').trim();
  settings.ai.openaiModel = String(settings.ai.openaiModel || '').trim() || DEFAULT_SETTINGS.ai.openaiModel;
  settings.ai.perplexityModel =
    String(settings.ai.perplexityModel || '').trim() || DEFAULT_SETTINGS.ai.perplexityModel;
  // Leo settings
  settings.ai.leoEndpoint = String(settings.ai.leoEndpoint || '').trim() || DEFAULT_SETTINGS.ai.leoEndpoint;
  settings.ai.leoModel = String(settings.ai.leoModel || '').trim() || DEFAULT_SETTINGS.ai.leoModel;

  settings.sync = deepMerge(DEFAULT_SETTINGS.sync, settings.sync || {});
  settings.sync.enabled = Boolean(settings.sync.enabled);
  settings.sync.url = String(settings.sync.url || '').trim();
  settings.sync.token = String(settings.sync.token || '').trim();

  return settings;
}

function normalizeLinks(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      if (!isPlainObject(item)) return null;
      const url = safeHttpUrl(item.url);
      if (!url) return null;
      return {
        id: typeof item.id === 'string' && item.id ? item.id : uid(),
        title: String(item.title || '').trim().slice(0, 80) || new URL(url).hostname,
        url,
      };
    })
    .filter(Boolean);
}

function normalizeProjects(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((group) => {
      if (!isPlainObject(group)) return null;
      return {
        id: typeof group.id === 'string' && group.id ? group.id : uid(),
        title: String(group.title || '').trim().slice(0, 80) || 'Без названия',
        collapsed: Boolean(group.collapsed),
        links: normalizeLinks(group.links),
      };
    })
    .filter(Boolean);
}

function normalizeNotes(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((note) => {
      if (!isPlainObject(note)) return null;
      return {
        id: typeof note.id === 'string' && note.id ? note.id : uid(),
        title: String(note.title || '').slice(0, 200),
        body: String(note.body || '').slice(0, 200000),
        updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : new Date().toISOString(),
      };
    })
    .filter(Boolean);
}

function normalizeTasks(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((task) => {
      if (!isPlainObject(task)) return null;
      return {
        id: typeof task.id === 'string' && task.id ? task.id : uid(),
        text: String(task.text || '').trim().slice(0, 500),
        done: Boolean(task.done),
        priority: Math.round(clampNumber(task.priority, 1, 3, 2)),
        createdAt: typeof task.createdAt === 'string' ? task.createdAt : new Date().toISOString(),
      };
    })
    .filter((task) => task && task.text);
}

function normalizeHistory(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(isPlainObject)
    .map((entry) => ({
      id: typeof entry.id === 'string' && entry.id ? entry.id : uid(),
      provider: entry.provider === 'perplexity' ? 'perplexity' : 'chatgpt',
      mode: entry.mode === 'api' ? 'api' : 'link',
      prompt: String(entry.prompt || '').slice(0, 4000),
      answer: String(entry.answer || '').slice(0, 100000),
      citations: Array.isArray(entry.citations)
        ? entry.citations.map((url) => safeHttpUrl(url)).filter(Boolean).slice(0, 8)
        : [],
      error: String(entry.error || '').slice(0, 500),
      createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : new Date().toISOString(),
    }))
    .filter((entry) => entry.prompt)
    .slice(-HISTORY_LIMIT);
}

function normalize(raw) {
  const merged = deepMerge(defaultState(), isPlainObject(raw) ? raw : {});
  merged.version = SCHEMA_VERSION;
  merged.settings = normalizeSettings(merged.settings);
  merged.links = normalizeLinks(merged.links);
  merged.projects = normalizeProjects(merged.projects);
  merged.notes = normalizeNotes(merged.notes);
  merged.tasks = normalizeTasks(merged.tasks);
  merged.aiHistory = normalizeHistory(merged.aiHistory);
  if (typeof merged.createdAt !== 'string') merged.createdAt = new Date().toISOString();
  if (typeof merged.updatedAt !== 'string') merged.updatedAt = merged.createdAt;
  return merged;
}

/* ---------- Хранилище ---------- */

class Store {
  constructor() {
    this.state = defaultState();
    this._listeners = new Set();
    this._chain = Promise.resolve();
    this._syncTimer = null;
  }

  async load() {
    try {
      const data = await chrome.storage.local.get(KEY);
      if (data && data[KEY]) this.state = normalize(data[KEY]);
    } catch (error) {
      console.warn('Glass Start: не удалось прочитать chrome.storage.local', error);
    }
    this.emit('load');
    return this.state;
  }

  subscribe(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  emit(reason, detail = {}) {
    for (const listener of [...this._listeners]) {
      try {
        listener(reason, detail);
      } catch (error) {
        console.error('Glass Start: ошибка обработчика состояния', error);
      }
    }
  }

  /** Изменяет состояние и сохраняет его. Мутатор работает с черновиком. */
  async update(mutator, detail = {}) {
    const draft = structuredClone(this.state);
    if (typeof mutator === 'function') mutator(draft);
    else if (isPlainObject(mutator)) Object.assign(draft, mutator);
    draft.updatedAt = new Date().toISOString();
    this.state = draft;
    let saveError = null;
    try {
      await this.persist();
    } catch (error) {
      saveError = error;
    }
    this.emit('change', detail);
    scheduleSync();
    if (saveError) throw saveError;
    return this.state;
  }

  async updateSettings(patch, detail = {}) {
    return this.update(
      (draft) => {
        draft.settings = deepMerge(draft.settings, patch);
        draft.settings = normalizeSettings(draft.settings);
      },
      { source: 'settings', ...detail },
    );
  }

  persist() {
    const snapshot = structuredClone(this.state);
    const run = this._chain.then(async () => {
      try {
        await chrome.storage.local.set({ [KEY]: snapshot });
      } catch (error) {
        throw new Error(`Не удалось сохранить данные: ${error.message || error}`);
      }
    });
    this._chain = run.catch(() => {});
    return run;
  }
}

export const store = new Store();

/* ---------- Погода: отдельный кэш, чтобы не раздувать экспорт и синхронизацию ---------- */

export async function getWeatherCache() {
  try {
    const data = await chrome.storage.local.get(WEATHER_KEY);
    const cache = data?.[WEATHER_KEY];
    return cache && typeof cache.fetchedAt === 'number' ? cache : null;
  } catch {
    return null;
  }
}

export async function setWeatherCache(cache) {
  try {
    await chrome.storage.local.set({ [WEATHER_KEY]: cache });
  } catch (error) {
    console.warn('Glass Start: не удалось закэшировать погоду', error);
  }
}

/* ---------- Фон в IndexedDB ---------- */

const DB_NAME = 'glassstart-assets';
const DB_STORE = 'files';

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Не удалось открыть IndexedDB'));
  });
}

export async function saveBackgroundImage(blob) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(blob, 'background');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Не удалось сохранить картинку'));
      tx.onabort = () => reject(tx.error || new Error('Сохранение картинки отменено'));
    });
  } finally {
    db.close();
  }
}

export async function loadBackgroundImage() {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const request = tx.objectStore(DB_STORE).get('background');
      tx.oncomplete = () => resolve(request.result || null);
      tx.onerror = () => reject(tx.error || new Error('Не удалось прочитать картинку'));
      tx.onabort = () => reject(tx.error || new Error('Чтение картинки отменено'));
    });
  } finally {
    db.close();
  }
}

export async function deleteBackgroundImage() {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).delete('background');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Не удалось удалить картинку'));
    });
  } finally {
    db.close();
  }
}

/* ---------- Экспорт и импорт ---------- */

/** Копия состояния без секретов: ключи API и токен синхронизации не экспортируются. */
export function toTransfer(state = store.state) {
  const copy = structuredClone(state);
  copy.settings.ai.openaiKey = '';
  copy.settings.ai.perplexityKey = '';
  copy.settings.sync.token = '';
  copy.exportedAt = new Date().toISOString();
  copy.app = 'glass-start';
  return copy;
}

export async function downloadBackup() {
  const data = JSON.stringify(toTransfer(store.state), null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `glass-start-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  await store.updateSettings({ lastBackupAt: new Date().toISOString() }, { source: 'backup' });
  return { ok: true };
}

export async function importBackup(file) {
  if (!file) throw new Error('Файл не выбран');
  let raw;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new Error('Не удалось прочитать JSON: файл повреждён или это не JSON');
  }
  if (!isPlainObject(raw) || !isPlainObject(raw.settings)) {
    throw new Error('Это не похоже на резервную копию Glass Start');
  }

  const next = normalize(raw);
  // Секреты остаются локальными и не берутся из файла.
  next.settings.ai.openaiKey = store.state.settings.ai.openaiKey;
  next.settings.ai.perplexityKey = store.state.settings.ai.perplexityKey;
  next.settings.sync.token = store.state.settings.sync.token;
  next.updatedAt = new Date().toISOString();

  store.state = next;
  await store.persist();
  store.emit('import');
  return next;
}

/* ---------- Синхронизация по HTTPS ---------- */

let lastSync = { at: null, ok: false, message: 'Синхронизация не выполнялась' };
let syncTimer = null;

export function getLastSync() {
  return { ...lastSync };
}

export function syncOriginPattern(url) {
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    throw new Error('Некорректный URL синхронизации');
  }
  if (parsed.protocol !== 'https:') throw new Error('Нужен HTTPS-адрес (http:// не поддерживается)');
  return `${parsed.origin}/*`;
}

export async function hasSyncPermission(url) {
  try {
    return await chrome.permissions.contains({ origins: [syncOriginPattern(url)] });
  } catch {
    return false;
  }
}

export async function requestSyncPermission(url) {
  try {
    return await chrome.permissions.request({ origins: [syncOriginPattern(url)] });
  } catch (error) {
    throw new Error(`Не удалось запросить разрешение: ${error.message || error}`);
  }
}

function authHeaders(token) {
  if (!token) return {};
  return { Authorization: /^[A-Za-z]+\s/.test(token) ? token : `Bearer ${token}` };
}

function scheduleSync() {
  const cfg = store.state.settings.sync;
  if (!cfg.enabled || !cfg.url) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncNow({ silent: true }).catch(() => {});
  }, 2500);
}

/**
 * Двусторонняя синхронизация одного JSON-документа.
 * Конфликт решается по updatedAt: более новая версия побеждает целиком.
 */
export async function syncNow({ silent = false } = {}) {
  const cfg = store.state.settings.sync;
  if (!cfg.enabled || !cfg.url) {
    const message = 'Синхронизация выключена или не задан URL';
    lastSync = { at: new Date().toISOString(), ok: false, message };
    if (!silent) throw new Error(message);
    return { ok: false, message };
  }

  try {
    const headers = authHeaders(cfg.token);
    const getResponse = await fetch(cfg.url, {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });

    let remote = null;
    if (getResponse.ok) {
      try {
        remote = await getResponse.json();
      } catch {
        remote = null;
      }
    } else if (getResponse.status !== 404) {
      throw new Error(`Сервер ответил HTTP ${getResponse.status}`);
    }

    const localTime = Date.parse(store.state.updatedAt) || 0;
    const remoteTime = remote ? Date.parse(remote.updatedAt) || 0 : 0;

    if (remote && isPlainObject(remote.settings) && remoteTime > localTime) {
      const next = normalize(remote);
      // Секреты не синхронизируются — сохраняем локальные.
      next.settings.ai.openaiKey = store.state.settings.ai.openaiKey;
      next.settings.ai.perplexityKey = store.state.settings.ai.perplexityKey;
      next.settings.sync = { ...store.state.settings.sync };
      store.state = next;
      await store.persist();
      store.emit('sync-adopt');
      lastSync = {
        at: new Date().toISOString(),
        ok: true,
        message: 'Получена более новая версия с сервера',
      };
      return { ok: true, direction: 'pull', message: lastSync.message };
    }

    const payload = JSON.stringify(toTransfer(store.state));
    const putResponse = await fetch(cfg.url, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: payload,
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (!putResponse.ok) throw new Error(`Сервер ответил HTTP ${putResponse.status}`);

    lastSync = { at: new Date().toISOString(), ok: true, message: 'Отправлено на сервер' };
    return { ok: true, direction: 'push', message: lastSync.message };
  } catch (error) {
    const message = error.name === 'TimeoutError'
      ? 'Сервер не ответил за 15 секунд'
      : error.message === 'Failed to fetch'
        ? 'Нет соединения с сервером (проверьте URL и разрешение)'
        : error.message || 'Ошибка синхронизации';
    lastSync = { at: new Date().toISOString(), ok: false, message };
    if (!silent) throw new Error(message);
    return { ok: false, message };
  }
}
