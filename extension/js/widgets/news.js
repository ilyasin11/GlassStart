import { store } from '../storage.js';

const GNEWS_API = 'https://gnews.io/api/v4/search';
const CACHE_VERSION = 'v3';
const CACHE_KEY = 'glassstart-news';
const IMG_KEY = 'glassstart-news-images';
const MAX_CACHE_ENTRIES = 20;
const MAX_ITEMS_PER_SOURCE = 30;
const MAX_ARTICLE_CACHE = 30;
const MAX_CONTENT_CHARS = 20000;
const MAX_HTML_CHARS = 300000;
const INLINE_HANDLER = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

function parseHtml(html) {
  const clean = String(html || '').slice(0, MAX_HTML_CHARS).replace(INLINE_HANDLER, '');
  return new DOMParser().parseFromString(clean, 'text/html');
}

const safeUrl = (value) => {
  try {
    const url = new URL(String(value || '').trim());
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
};

async function fetchText(url, init = {}) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  // ASCII-часть заголовка читается любой однобайтной кодировкой.
  const head = new TextDecoder('latin1').decode(buf.slice(0, 2048));
  const charset =
    (res.headers.get('content-type') || '').match(/charset=["']?([\w-]+)/i)?.[1] ||
    head.match(/<\?xml[^>]*encoding=["']([\w-]+)["']/i)?.[1] ||
    head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ||
    'utf-8';
  let decoder;
  try {
    decoder = new TextDecoder(charset.toLowerCase());
  } catch {
    decoder = new TextDecoder('utf-8');
  }
  return decoder.decode(buf);
}

function attachImage(img, url, onFail) {
  let triedBlob = false;
  img.addEventListener('load', () => {
    if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
  }, { once: true });
  img.addEventListener('error', async () => {
    if (!triedBlob) {
      triedBlob = true;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (!blob.type.startsWith('image/')) throw new Error(`не изображение: ${blob.type}`);
        img.src = URL.createObjectURL(blob);
        return;
      } catch (error) {
        console.warn('[Glass Start] картинка не загрузилась:', url, error.message);
      }
    }
    onFail();
  });
  img.src = url;
}

function makeThumb(li, url) {
  if (!url || li.querySelector('.news-thumb')) return;
  const thumb = document.createElement('div');
  thumb.className = 'news-thumb';
  thumb.hidden = true;
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  const drop = () => {
    thumb.remove();
    li.classList.remove('has-thumb');
  };
  img.addEventListener('load', () => {
    if (img.naturalWidth < 48 || img.naturalHeight < 48) {
      drop();
      return;
    }
    thumb.hidden = false;
    li.classList.add('has-thumb');
  });
  thumb.append(img);
  li.prepend(thumb);
  attachImage(img, url, drop);
}

function resolveUrl(value, base, httpsOnly = false) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw, base);
    if (httpsOnly) return url.protocol === 'https:' ? url.href : '';
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

function ago(iso) {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return '';
  const rtf = new Intl.RelativeTimeFormat('ru', { numeric: 'auto' });
  const minutes = Math.round((time - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return rtf.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 48) return rtf.format(hours, 'hour');
  return rtf.format(Math.round(hours / 24), 'day');
}

function buildQuery(tags) {
  const parts = [];
  let length = 0;
  for (const tag of tags) {
    const part = `"${String(tag).replace(/"/g, '')}"`;
    const add = (parts.length ? 4 : 0) + part.length;
    if (length + add > 200) break;
    parts.push(part);
    length += add;
  }
  return parts.join(' OR ');
}

async function readCache() {
  const data = await chrome.storage.local.get(CACHE_KEY);
  const raw = data[CACHE_KEY] || {};
  const clean = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith(`${CACHE_VERSION}|`)) clean[k] = v;
  }
  if (Object.keys(clean).length !== Object.keys(raw).length) {
    await chrome.storage.local.set({ [CACHE_KEY]: clean });
  }
  return clean;
}

async function writeCache(cache) {
  try {
    await chrome.storage.local.set({ [CACHE_KEY]: cache });
  } catch {
    // Кэ новостей best-effort: при нехватке квоты просто пропускаем запись.
  }
}

const ALLOWED_TAGS = new Set([
  'P', 'BR', 'SPAN', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'UL', 'OL', 'LI', 'DL', 'DT', 'DD',
  'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'SUB', 'SUP', 'MARK',
  'A', 'BLOCKQUOTE', 'FIGURE', 'FIGCAPTION', 'CODE', 'PRE', 'HR',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'DIV',
]);
const DROP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON',
  'SELECT', 'TEXTAREA', 'NOSCRIPT', 'SVG', 'VIDEO', 'AUDIO', 'SOURCE',
  'LINK', 'META', 'CANVAS',
]);

function sanitize(html, baseUrl, showImages) {
  const doc = parseHtml(html);
  const out = document.createDocumentFragment();

  const walk = (node, parent) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        parent.append(document.createTextNode(child.nodeValue));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName;
      if (DROP_TAGS.has(tag)) continue;

      if (tag === 'IMG') {
        if (!showImages) continue;
        const raw = child.getAttribute('src') || child.getAttribute('data-src') || child.getAttribute('data-lazy-src');
        const src = resolveUrl(raw, baseUrl, true);
        if (!src) continue;
        const img = document.createElement('img');
        img.alt = (child.getAttribute('alt') || '').slice(0, 200);
        img.loading = 'lazy';
        img.decoding = 'async';
        attachImage(img, src, () => img.remove());
        parent.append(img);
        continue;
      }

      if (!ALLOWED_TAGS.has(tag)) {
        walk(child, parent);
        continue;
      }

      const el = document.createElement(tag.toLowerCase());
      if (tag === 'A') {
        const href = resolveUrl(child.getAttribute('href'), baseUrl);
        if (href) {
          el.href = href;
          el.target = '_blank';
          el.rel = 'noopener noreferrer';
        }
      }
      walk(child, el);
      parent.append(el);
    }
  };

  walk(doc.body, out);
  return out;
}

function textLength(html) {
  return parseHtml(html).body.textContent.trim().length;
}

const pageCache = new Map();
const queue = [];
let queueActive = 0;

function enqueue(fn) {
  queue.push(fn);
  pump();
}

function pump() {
  while (queueActive < 2 && queue.length) {
    queueActive++;
    const fn = queue.shift();
    fn().catch(() => {}).finally(() => {
      queueActive--;
      pump();
    });
  }
}

const JUNK_SELECTOR = [
  'script', 'style', 'noscript', 'iframe', 'nav', 'header', 'footer', 'aside',
  'form', 'button', 'svg',
  '[class*="share"]', '[class*="comment"]', '[class*="related"]',
  '[class*="banner"]', '[class*="advert"]', '[id*="comment"]',
].join(',');

function extractMain(doc) {
  doc.querySelectorAll(JUNK_SELECTOR).forEach((node) => node.remove());
  const candidates = [
    '[itemprop="articleBody"]', 'article', '.article-formatted-body',
    '.post-content', '.entry-content', '.article__content', 'main',
  ];
  for (const selector of candidates) {
    const node = doc.querySelector(selector);
    if (node && node.textContent.trim().length > 500) return node.innerHTML;
  }
  let best = null;
  let bestLength = 0;
  for (const node of doc.querySelectorAll('div, section')) {
    const length = [...node.querySelectorAll(':scope > p')]
      .reduce((sum, p) => sum + p.textContent.length, 0);
    if (length > bestLength) {
      best = node;
      bestLength = length;
    }
  }
  return best && bestLength > 400 ? best.innerHTML : '';
}

async function fetchPage(url) {
  if (pageCache.has(url)) return pageCache.get(url);
  const rawHtml = await fetchText(url, { signal: AbortSignal.timeout(15000) });
  const doc = parseHtml(rawHtml);
  // og:image нужно прочитать до extractMain(): он удаляет метаданные.
  const og = doc.querySelector('meta[property="og:image"], meta[name="twitter:image"]')?.getAttribute('content');
  const image = resolveUrl(og, url, true);
  const page = { html: extractMain(doc), image };
  pageCache.set(url, page);
  if (pageCache.size > MAX_ARTICLE_CACHE) {
    pageCache.delete(pageCache.keys().next().value);
  }
  return page;
}

const DAY = 24 * 3600 * 1000;

async function ogImageFor(article) {
  const data = await chrome.storage.local.get(IMG_KEY);
  const hit = (data[IMG_KEY] || {})[article.url];
  if (hit && typeof hit === 'object' && Date.now() - hit.at < (hit.image ? 30 * DAY : DAY)) {
    return hit.image;
  }
  const { image } = await fetchPage(article.url); // при ошибке исключение, ничего не записываем
  const fresh = (await chrome.storage.local.get(IMG_KEY))[IMG_KEY] || {}; // перечитать: две задачи пишут параллельно
  fresh[article.url] = { image: image || '', at: Date.now() };
  const keys = Object.keys(fresh);
  if (keys.length > 300) {
    for (const key of keys.sort((x, y) => (fresh[x]?.at || 0) - (fresh[y]?.at || 0)).slice(0, keys.length - 300)) {
      delete fresh[key];
    }
  }
  await chrome.storage.local.set({ [IMG_KEY]: fresh });
  return image || '';
}

function pickImage(el, htmlParts, base) {
  const enclosure = [...el.querySelectorAll('enclosure')]
    .find((node) => (node.getAttribute('type') || '').startsWith('image/'));
  if (enclosure) {
    const url = resolveUrl(enclosure.getAttribute('url'), base, true);
    if (url) return url;
  }
  for (const name of ['content', 'thumbnail']) {
    for (const node of el.getElementsByTagNameNS('*', name)) {
      const url = node.getAttribute('url');
      const type = node.getAttribute('type') || node.getAttribute('medium') || '';
      if (!url || (name !== 'thumbnail' && !type.startsWith('image'))) continue;
      const resolved = resolveUrl(url, base, true);
      if (resolved) return resolved;
    }
  }
  for (const html of htmlParts) {
    const img = parseHtml(html).querySelector('img');
    const raw = img && (img.getAttribute('src') || img.getAttribute('data-src'));
    const resolved = resolveUrl(raw, base, true);
    if (resolved) return resolved;
  }
  return '';
}

async function fetchRss(src) {
  const text = await fetchText(src.url, {
    signal: AbortSignal.timeout(15000),
    headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' },
  });
  const xml = new DOMParser().parseFromString(text, 'text/xml');
  if (xml.querySelector('parsererror')) throw new Error('не удалось разобрать ленту');

  const plain = (html) => new DOMParser()
    .parseFromString(String(html || ''), 'text/html')
    .body.textContent.replace(/\s+/g, ' ').trim();

  return [...xml.querySelectorAll('item, entry')]
    .slice(0, MAX_ITEMS_PER_SOURCE)
    .map((el, index) => {
      const text = (selector) => el.querySelector(selector)?.textContent?.trim() || '';
      const isAtom = el.localName === 'entry';
      const links = [...el.querySelectorAll('link')];
      const link = links.find((node) => node.getAttribute('rel') === 'alternate')
        || links.find((node) => node.getAttribute('href'))
        || links[0];
      const url = safeUrl(link?.getAttribute('href') || link?.textContent || text('guid'));
      const encoded = el.getElementsByTagNameNS('*', 'encoded')[0]?.textContent || '';
      const fullRaw = encoded || (isAtom ? text('content') : '');
      const descRaw = text('description') || text('summary');
      const fullHtml = fullRaw || (descRaw.length > 1500 ? descRaw : '');

      return {
        title: text('title'),
        description: plain(descRaw || fullRaw).slice(0, 400),
        url,
        publishedAt: text('pubDate') || text('published') || text('updated'),
        source: src.title,
        image: pickImage(el, [fullRaw, descRaw], src.url),
        contentHtml: index < 8 ? fullHtml.slice(0, MAX_CONTENT_CHARS) : '',
      };
    })
    .filter((article) => article.title && article.url);
}

async function fetchGnews(config, src) {
  if (!config.apiKey) throw new Error('нужен API-ключ GNews в настройках');
  const query = buildQuery(config.tags);
  if (!query) throw new Error('добавьте теги в настройках');

  const url = new URL(GNEWS_API);
  url.searchParams.set('q', query);
  url.searchParams.set('lang', config.lang);
  url.searchParams.set('max', '10');
  url.searchParams.set('apikey', config.apiKey);

  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (res.status === 401 || res.status === 403) throw new Error('неверный API-ключ');
  if (res.status === 429) throw new Error('лимит GNews исчерпан (100 запросов в день)');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();

  return (data.articles || []).map((article) => {
    const image = safeUrl(article.image);
    return {
      title: String(article.title || ''),
      description: String(article.description || ''),
      url: safeUrl(article.url),
      publishedAt: String(article.publishedAt || ''),
      source: String(article.source?.name || src.title),
      image: image.startsWith('https://') ? image : '',
      contentHtml: '',
    };
  }).filter((article) => article.title && article.url);
}

async function loadSource(src, config, force, cache) {
  const key = src.type === 'gnews'
    ? `${CACHE_VERSION}|gnews|${config.lang}|${buildQuery(config.tags)}`
    : `${CACHE_VERSION}|rss|${src.url}`;
  const hit = cache[key];
  if (!force && hit && Date.now() - hit.fetchedAt < config.refreshMinutes * 60000) {
    return { items: hit.items };
  }
  try {
    const items = src.type === 'gnews' ? await fetchGnews(config, src) : await fetchRss(src);
    cache[key] = { fetchedAt: Date.now(), items };
    return { items };
  } catch (error) {
    const message = error.name === 'TimeoutError' ? 'нет ответа за 15 секунд'
      : error.message === 'Failed to fetch' ? 'нет соединения или нет разрешения на сайт'
        : error.message;
    return { items: hit?.items || [], error: `${src.title}: ${message}` };
  }
}

function trimCache(cache) {
  const keys = Object.keys(cache);
  const oldest = keys
    .sort((a, b) => (cache[a].fetchedAt || 0) - (cache[b].fetchedAt || 0))
    .slice(0, Math.max(0, keys.length - MAX_CACHE_ENTRIES));
  for (const key of oldest) delete cache[key];
  for (const entry of Object.values(cache)) {
    if (Array.isArray(entry.items) && entry.items.length > MAX_ITEMS_PER_SOURCE) {
      entry.items = entry.items.slice(0, MAX_ITEMS_PER_SOURCE);
    }
  }
}

function buildShell(root) {
  const head = document.createElement('div');
  head.className = 'card-head';
  const title = document.createElement('h2');
  title.className = 'card-title';
  title.textContent = 'Новости';
  const actions = document.createElement('div');
  actions.className = 'news-head-actions';
  const expand = document.createElement('button');
  expand.className = 'icon-btn';
  expand.type = 'button';
  expand.dataset.expand = '';
  expand.title = 'Развернуть';
  expand.setAttribute('aria-label', 'Развернуть панель');
  expand.textContent = '⤢';
  const refresh = document.createElement('button');
  refresh.className = 'icon-btn';
  refresh.type = 'button';
  refresh.dataset.refresh = '';
  refresh.title = 'Обновить';
  refresh.setAttribute('aria-label', 'Обновить новости');
  refresh.textContent = '↻';
  actions.append(expand, refresh);
  head.append(title, actions);

  const chips = document.createElement('div');
  chips.className = 'filters';
  chips.dataset.sources = '';
  chips.setAttribute('role', 'group');
  chips.setAttribute('aria-label', 'Источники');

  const scroll = document.createElement('div');
  scroll.className = 'news-scroll';
  scroll.dataset.scroll = '';
  const list = document.createElement('ul');
  list.className = 'task-list news-list';
  list.dataset.list = '';
  list.setAttribute('aria-label', 'Новости');
  scroll.append(list);

  const status = document.createElement('div');
  status.className = 'notes-status muted';
  status.dataset.status = '';
  status.setAttribute('aria-live', 'polite');

  const error = document.createElement('div');
  error.className = 'error-box';
  error.dataset.error = '';
  error.hidden = true;

  root.classList.add('news');
  root.replaceChildren(head, chips, scroll, status, error);
  return { chips, list, status, error, refresh, expand, scroll };
}

export function mount(root, ctx) {
  const { chips: chipsEl, list, status, error: errEl, refresh, expand, scroll: scrollEl } = buildShell(root);
  let active = 'all';
  let requestToken = 0;
  let alive = true;
  let lastSignature = '';
  let openLi = null;

  const imgObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      imgObserver.unobserve(entry.target);
      entry.target.__needImage?.();
    }
  }, { root: scrollEl, rootMargin: '300px' });

  const config = () => store.state.settings.news;
  const signature = () => {
    const { height, ...rest } = config();
    return JSON.stringify(rest);
  };
  const rootFont = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const configuredHeight = () => Math.min(120, Math.max(12, Number(config().height) || 34));
  const applyHeight = () => {
    if (scrollEl.classList.contains('is-expanded')) return;
    scrollEl.style.height = `${configuredHeight()}rem`;
  };
  let resizeTimer = 0;
  const saveHeight = () => {
    if (!alive || scrollEl.classList.contains('is-expanded')) return;
    const rem = Math.round((scrollEl.offsetHeight / rootFont()) * 10) / 10;
    if (!Number.isFinite(rem) || Math.abs(rem - configuredHeight()) < 0.5) return;
    store.updateSettings({ news: { height: rem } }, { source: 'news-size' }).catch(() => {});
  };
  const onPointerUp = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(saveHeight, 50);
  };

  const showError = (message) => {
    errEl.textContent = message;
    errEl.hidden = false;
  };
  const hideError = () => {
    errEl.hidden = true;
    errEl.textContent = '';
  };

  function renderChips() {
    chipsEl.replaceChildren();
    const make = (value, text) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `chip${active === value ? ' is-active' : ''}`;
      button.textContent = text;
      button.setAttribute('aria-pressed', String(active === value));
      button.addEventListener('click', () => {
        active = value;
        renderChips();
        load(false);
      });
      return button;
    };
    chipsEl.append(make('all', 'Все'));
    for (const src of config().sources.filter((item) => item.enabled)) {
      chipsEl.append(make(src.id, src.title));
    }
  }

  function renderEmpty(text, withButton = false) {
    list.replaceChildren();
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = text;
    if (withButton) {
      const button = document.createElement('button');
      button.className = 'btn btn-primary';
      button.type = 'button';
      button.textContent = 'Открыть настройки';
      button.addEventListener('click', () => ctx.openSettings());
      li.append(document.createElement('br'), button);
    }
    list.append(li);
  }

  function buildCard(article) {
    const li = document.createElement('li');
    li.className = 'news-card';

    const body = document.createElement('div');
    body.className = 'news-body';
    const title = document.createElement('a');
    title.className = 'news-title';
    title.href = article.url;
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
    title.textContent = article.title;

    const meta = document.createElement('div');
    meta.className = 'news-meta muted';
    const sources = Array.isArray(article.sources) ? article.sources : [article.source];
    meta.textContent = [sources.join(', '), ago(article.publishedAt)].filter(Boolean).join(' · ');
    body.append(title, meta);

    if (article.description) {
      const description = document.createElement('p');
      description.className = 'news-desc';
      description.textContent = article.description;
      body.append(description);
    }

    const actions = document.createElement('div');
    actions.className = 'news-actions filters';
    const readButton = document.createElement('button');
    readButton.type = 'button';
    readButton.className = 'chip';
    readButton.textContent = 'Читать';
    const external = document.createElement('a');
    external.className = 'news-ext muted';
    external.href = article.url;
    external.target = '_blank';
    external.rel = 'noopener noreferrer';
    external.textContent = 'На сайте ↗';
    actions.append(readButton, external);
    body.append(actions);
    li.append(body);

    const toggle = () => {
      if (li.closeArticle) li.closeArticle();
      else openArticle(li, article, readButton);
    };
    readButton.addEventListener('click', toggle);
    title.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      toggle();
    });

    const c2 = config();
    if (c2.showImages) {
      li.__needImage = () => {
        if (article.image) {
          makeThumb(li, article.image);
          return;
        }
        if (!c2.fetchFullText) return;
        enqueue(async () => {
          const url = await ogImageFor(article);
          if (url && li.isConnected) makeThumb(li, url);
        });
      };
      imgObserver.observe(li);
    }
    return li;
  }

  async function openArticle(li, article, readButton) {
    if (openLi && openLi !== li && openLi.closeArticle) openLi.closeArticle();
    const box = document.createElement('div');
    box.className = 'news-article';
    box.textContent = 'Загрузка статьи…';
    li.append(box);
    li.classList.add('is-open');
    readButton.textContent = 'Свернуть';
    openLi = li;

    li.closeArticle = () => {
      box.remove();
      li.classList.remove('is-open');
      readButton.textContent = 'Читать';
      if (openLi === li) openLi = null;
      li.closeArticle = null;
    };

    const settings = config();
    let html = article.contentHtml || '';
    let note = '';
    try {
      if (textLength(html) < 400 && settings.fetchFullText) {
        const page = await fetchPage(article.url);
        if (!page.html) throw new Error('не удалось выделить текст статьи');
        html = page.html;
      }
    } catch (error) {
      note = `Не удалось загрузить полный текст (${error.name === 'TimeoutError' ? 'нет ответа' : error.message}). Откройте статью на сайте.`;
    }
    if (!li.closeArticle) return;

    box.replaceChildren();
    if (html && textLength(html) >= 40) {
      box.append(sanitize(html, article.url, settings.showImages));
    } else {
      const paragraph = document.createElement('p');
      paragraph.textContent = article.description || 'Текст недоступен.';
      box.append(paragraph);
    }
    if (note) {
      const paragraph = document.createElement('p');
      paragraph.className = 'muted';
      paragraph.textContent = note;
      box.append(paragraph);
    }

    const foot = document.createElement('div');
    foot.className = 'news-article-foot muted';
    const source = document.createElement('a');
    source.href = article.url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    source.textContent = `Источник: ${(Array.isArray(article.sources) ? article.sources : [article.source]).join(', ')} ↗`;
    foot.append(source);
    box.append(foot);
  }

  function renderArticles(items) {
    imgObserver.disconnect();
    list.replaceChildren();
    openLi = null;
    if (!items.length) {
      renderEmpty('Новостей не найдено');
      return;
    }
    for (const article of items) list.append(buildCard(article));
  }

  async function load(force) {
    const myRequest = ++requestToken;
    hideError();
    status.textContent = 'Загрузка…';

    const settings = config();
    const enabled = settings.sources.filter((src) => src.enabled);
    if (!enabled.length) {
      renderEmpty('Выберите источники новостей в настройках', true);
      status.textContent = '';
      return;
    }
    const chosen = active === 'all' ? enabled : enabled.filter((src) => src.id === active);
    if (!chosen.length) {
      active = 'all';
      chosen.push(...enabled);
    }

    let cache = {};
    try {
      cache = await readCache();
    } catch {
      cache = {};
    }
    const results = await Promise.all(chosen.map((src) => loadSource(src, settings, force, cache)));
    if (myRequest !== requestToken || !alive) return;

    trimCache(cache);
    await writeCache(cache);

    const normUrl = (u) => {
      try {
        const x = new URL(u);
        x.hash = '';
        x.search = '';
        x.hostname = x.hostname.replace(/^www\./, '');
        return x.href.replace(/\/+$/, '');
      } catch {
        return u;
      }
    };
    const normTitle = (t) => `t:${String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`;

    const byKey = new Map();
    let items = [];
    for (const a of results.flatMap((result) => result.items)) {
      const item = Array.isArray(a.sources) ? a : { ...a, sources: [a.source] };
      const k1 = normUrl(item.url);
      const k2 = normTitle(item.title);
      const hit = byKey.get(k1) || byKey.get(k2);
      if (hit) {
        if (!hit.sources.includes(item.source)) hit.sources.push(item.source);
        if (!hit.image && item.image) hit.image = item.image;
        if (!hit.contentHtml && item.contentHtml) hit.contentHtml = item.contentHtml;
        continue;
      }
      byKey.set(k1, item);
      byKey.set(k2, item);
      items.push(item);
    }

    if (settings.filterByTags && settings.tags.length) {
      const needles = settings.tags.map((tag) => tag.toLowerCase());
      items = items.filter((article) => needles.some((needle) => (
        `${article.title} ${article.description}`.toLowerCase().includes(needle)
      )));
    }
    items.sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
    renderArticles(items.slice(0, settings.max));

    const errors = results.map((result) => result.error).filter(Boolean);
    if (errors.length) showError(errors.join(' · '));
    status.textContent = `Источников: ${chosen.length} · обновлено ${
      new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    }`;
  }

  refresh.addEventListener('click', () => load(true));
  expand.addEventListener('click', () => {
    const expanded = scrollEl.classList.toggle('is-expanded');
    expand.title = expanded ? 'Свернуть' : 'Развернуть';
    expand.setAttribute('aria-label', expanded ? 'Свернуть панель' : 'Развернуть панель');
    expand.textContent = expanded ? '⤡' : '⤢';
    scrollEl.style.height = expanded ? '' : `${configuredHeight()}rem`;
  });
  document.addEventListener('pointerup', onPointerUp);
  store.subscribe(() => {
    if (!alive) return;
    applyHeight();
    if (signature() !== lastSignature) {
      lastSignature = signature();
      if (active !== 'all' && !config().sources.some((src) => src.id === active && src.enabled)) {
        active = 'all';
      }
      renderChips();
      load(false);
    }
  });

  lastSignature = signature();
  renderChips();
  applyHeight();
  load(false);
  return () => {
    alive = false;
    requestToken++;
    imgObserver.disconnect();
    document.removeEventListener('pointerup', onPointerUp);
    clearTimeout(resizeTimer);
  };
}
