import {attachmentBox} from '../attachments.js';
import { store } from '../storage.js';
import { buildProviderUrl, normalizeAiProviders } from '../storage.js';

function timeOf(iso) {
  try {
    return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return '';
  }
}

function apiError(status, body) {
  if (status === 401 || status === 403) return 'Неверный API-ключ или нет доступа. Проверьте настройки.';
  if (status === 429) return 'Превышен лимит запросов. Попробуйте позже.';
  if (status >= 500) return `Сервер недоступен (HTTP ${status}).`;
  let d = '';
  try {
    const p = JSON.parse(body);
    d = p?.error?.message || p?.message || '';
  } catch {}
  return `Ошибка API (HTTP ${status})${d ? `: ${d.slice(0, 200)}` : ''}`;
}

async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    try {
      const a = document.createElement('textarea');
      a.value = t;
      a.style.position = 'fixed';
      a.style.opacity = '0';
      document.body.append(a);
      a.select();
      const ok = document.execCommand('copy');
      a.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function getLogoSvg(name) {
  // Simple fallback logos using first letter
  const initial = name.trim().charAt(0).toUpperCase();
  return `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <rect width="16" height="16" rx="3" fill="currentColor" opacity="0.15"/>
    <text x="50%" y="55%" dominant-baseline="central" text-anchor="middle" font-size="10" font-weight="600" fill="currentColor">${initial}</text>
  </svg>`;
}

function renderLogo(logo, name, size = 16) {
  if (logo) {
    return `<img src="${logo}" alt="" width="${size}" height="${size}" style="border-radius:3px;" loading="lazy">`;
  }
  return getLogoSvg(name);
}

export function mount(root, ctx) {
  root.classList.add('ai-search');

  // Initial render - will be updated by renderTabs()
  root.innerHTML = `
    <div class="ai-tabs" role="tablist" aria-label="Провайдер ИИ"></div>
    <form class="ai-form">
      <div class="ai-input-wrap">
        <textarea class="input ai-input" data-input maxlength="4000" rows="2" placeholder="Спросите что-нибудь… Enter — действие, Shift+Enter — перенос" aria-label="Запрос к ИИ"></textarea>
        <button class="ai-clear" type="button" data-clear hidden aria-label="Очистить запрос" title="Очистить запрос">×</button>
      </div>
      <div class="ai-actions">
        <span class="muted hint" data-hint></span>
        <button class="btn btn-primary" type="submit" data-send></button>
        <button class="btn btn-ghost" type="button" data-copy hidden>Копировать запрос</button>
        <button class="btn btn-danger" type="button" data-stop hidden>Стоп</button>
      </div>
    </form>
    <div class="error-box" data-error hidden></div>
    <section class="ai-history-wrap" data-history-wrap>
      <button class="ai-history-toggle" type="button" data-history-toggle aria-expanded="true">
        <span class="ai-history-title">История</span>
        <span class="ai-history-count" data-history-count></span>
        <svg class="ai-history-chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"></path></svg>
      </button>
      <div class="ai-history" data-history aria-live="polite"></div>
    </section>`;

  const form = root.querySelector('.ai-form');
  const input = root.querySelector('[data-input]');
  const historyEl = root.querySelector('[data-history]');
  const errorEl = root.querySelector('[data-error]');
  const hintEl = root.querySelector('[data-hint]');
  const sendBtn = root.querySelector('[data-send]');
  const copyBtn = root.querySelector('[data-copy]');
  const stopBtn = root.querySelector('[data-stop]');
  const tabsEl = root.querySelector('.ai-tabs');
  const clearBtn = root.querySelector('[data-clear]');
  const historyWrap = root.querySelector('[data-history-wrap]');
  const historyToggle = root.querySelector('[data-history-toggle]');
  const historyCount = root.querySelector('[data-history-count]');

  const attachments=attachmentBox(form,input,showError);
  let sending=false;
  let historyCollapsed = store.state.settings.ai.historyCollapsed !== false;

  function applyHistoryState() {
    historyWrap.classList.toggle('is-collapsed', historyCollapsed);
    historyToggle.setAttribute('aria-expanded', String(!historyCollapsed));
  }

  function syncClear() {
    clearBtn.hidden = input.value.length === 0;
  }

  let providers = [];
  let provider = store.state.settings.ai.provider;
  let controller = null;
  let alive = true;

  function showError(m) { errorEl.textContent = m; errorEl.hidden = false; }
  function hideError() { errorEl.hidden = true; errorEl.textContent = ''; }

  function getEnabledProviders() {
    return providers.filter(p => p.enabled);
  }

  function getCurrentProvider() {
    return getEnabledProviders().find(p => p.id === provider) || getEnabledProviders()[0] || null;
  }

  function renderTabs() {
    const enabled = getEnabledProviders();
    tabsEl.innerHTML = '';

    if (!enabled.length) {
      tabsEl.innerHTML = `<span class="muted hint" style="padding:4px 8px;">Нет активных сервисов</span>`;
      return;
    }

    for (const p of enabled) {
      const btn = document.createElement('button');
      btn.className = 'ai-tab';
      btn.type = 'button';
      btn.role = 'tab';
      btn.dataset.provider = p.id;
      btn.setAttribute('aria-selected', 'false');
      btn.innerHTML = `${renderLogo(p.logo, p.title, 16)} <span>${p.title}</span>`;
      if (p.id === provider) {
        btn.classList.add('is-active');
        btn.setAttribute('aria-selected', 'true');
      }
      btn.addEventListener('click', () => {
        provider = p.id;
        store.updateSettings({ ai: { provider: p.id } }, { source: 'ai' }).catch(() => ctx.toast('Не сохранено'));
        renderTabs();
        updateHint();
        input.focus();
      });
      tabsEl.append(btn);
    }
  }

  function updateHint() {
    attachments.visible(getCurrentProvider()?.id==="chatgpt");
    const p = getCurrentProvider();
    if (!p) {
      hintEl.textContent = 'Нет активных сервисов';
      sendBtn.textContent = 'Настроить';
      copyBtn.hidden = true;
      return;
    }

    const hasQuery = p.url.includes('{query}');
    const isApiProvider = (p.id === 'perplexity' || p.id === 'chatgpt') && store.state.settings.ai.apiEnabled;

    if (isApiProvider) {
      hintEl.textContent = 'Режим API — ответ в карточке';
      sendBtn.textContent = 'Отправить';
      copyBtn.hidden = true;
    } else if (hasQuery) {
      hintEl.textContent = 'Веб-чат — откроется в новой вкладке';
      sendBtn.textContent = 'Отправить';
      copyBtn.hidden = true;
    } else {
      hintEl.textContent = 'Веб-чат — текст не передаётся';
      sendBtn.textContent = 'Открыть чат';
      copyBtn.hidden = false;
    }
  }

  function buildEntry(e) {
    const art = document.createElement('article');
    art.className = `ai-entry${e.error ? ' is-error' : ''}`;

    const head = document.createElement('header');
    head.className = 'ai-entry-head';

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = e.displayName || e.provider;

    const tm = document.createElement('time');
    tm.className = 'muted';
    tm.dateTime = e.createdAt;
    tm.textContent = `${timeOf(e.createdAt)} · ${e.mode === 'api' ? 'API' : 'веб-чат'}`;

    const acts = document.createElement('div');
    acts.className = 'ai-entry-actions';

    if (e.answer) {
      const cb = document.createElement('button');
      cb.className = 'mini-btn';
      cb.type = 'button';
      cb.textContent = 'Копировать';
      cb.addEventListener('click', async () => {
        const ok = await copyText(e.answer);
        ctx.toast(ok ? 'Скопировано' : 'Не удалось');
      });
      acts.append(cb);
    }

    // "Open" button only if we have a valid URL for this provider
    const entryProvider = providers.find(p => p.id === e.provider);
    const entryUrl = entryProvider?.url;
    if (entryUrl) {
      const hasQuery = entryUrl.includes('{query}');
      if (e.mode === 'link' || hasQuery) {
        const ol = document.createElement('a');
        ol.className = 'mini-btn';
        ol.href = hasQuery ? buildProviderUrl(entryUrl, e.prompt) : entryUrl;
        ol.target = '_blank';
        ol.rel = 'noopener noreferrer';
        ol.textContent = hasQuery ? 'Открыть' : 'Открыть чат';
        ol.title = `Открыть в ${e.displayName || e.provider}`;
        acts.append(ol);
      }
    }

    head.append(badge, tm, acts);

    const pr = document.createElement('p');
    pr.className = 'ai-prompt';
    pr.textContent = e.prompt;

    const an = document.createElement('p');
    an.className = 'ai-answer';
    an.dataset.answerId = e.id;
    if (e.answer) {
      an.textContent = e.answer;
    } else if (e.mode === 'link') {
      an.classList.add('muted');
      an.textContent = 'Открыто в новой вкладке — ответ на сайте.';
    } else {
      an.textContent = 'Ожидание…';
    }

    art.append(head, pr, an);

    if (e.error) {
      const er = document.createElement('div');
      er.className = 'error-box';
      er.textContent = e.error;
      art.append(er);
    }

    if (e.citations?.length) {
      const ul = document.createElement('ul');
      ul.className = 'ai-citations';
      e.citations.slice(0, 8).forEach(u => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = u;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = u.replace(/^https?:\/\//, '').slice(0, 80);
        li.append(a);
        ul.append(li);
      });
      art.append(ul);
    }

    return art;
  }

  function renderHistory() {
    historyEl.replaceChildren();
    const items = [...store.state.aiHistory].reverse();
    historyCount.textContent = items.length ? String(items.length) : '';
    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'ai-empty';
      p.textContent = 'История пуста. Задайте вопрос.';
      historyEl.append(p);
      return;
    }
    items.forEach(e => historyEl.append(buildEntry(e)));
  }

  function ansNode(id) {
    return historyEl.querySelector(`[data-answer-id="${CSS.escape(id)}"]`);
  }

  async function saveEntry(e, rep = true) {
    await store.update(d => {
      if (rep) d.aiHistory = d.aiHistory.filter(i => i.id !== e.id);
      d.aiHistory.push({
        id: e.id,
        provider: e.provider,
        mode: e.mode,
        prompt: e.prompt,
        answer: e.answer,
        citations: e.citations || [],
        error: e.error || '',
        createdAt: e.createdAt,
        displayName: e.displayName || '',
      });
      if (d.aiHistory.length > 20) d.aiHistory = d.aiHistory.slice(-20);
    }, { source: 'ai' });
  }

  function humanErr(e) {
    if (e.name === 'AbortError') return '';
    if (e instanceof TypeError) return 'Нет связи с API. Проверьте интернет и разрешения.';
    return e.message || 'Ошибка API';
  }

  async function runApi(entry,content=entry.prompt) {
    const s = store.state.settings.ai;
    const isOpenAI = entry.provider === 'chatgpt';
    const isPerplexity = entry.provider === 'perplexity';

    if (!isOpenAI && !isPerplexity) {
      entry.error = 'API-режим доступен только для OpenAI и Perplexity';
      return;
    }

    const endpoint = isOpenAI
      ? 'https://api.openai.com/v1/chat/completions'
      : 'https://api.perplexity.ai/chat/completions';
    const key = isOpenAI ? s.openaiKey : s.perplexityKey;
    const model = isOpenAI ? s.openaiModel : s.perplexityModel;

    if (!key) {
      entry.error = `Ключ ${isOpenAI ? 'OpenAI' : 'Perplexity'} не задан`;
      return;
    }

    controller = new AbortController();
    stopBtn.hidden = false;
    sendBtn.disabled = true;
    const nd = ansNode(entry.id);
    if (nd) { nd.textContent = ''; nd.classList.add('is-streaming'); }

    let buf = '', ans = '';
    const consume = line => {
      const t = line.trim();
      if (!t.startsWith('data:')) return;
      const d = t.slice(5).trim();
      if (!d || d === '[DONE]') return;
      let j;
      try { j = JSON.parse(d); } catch { return; }
      const dt = j.choices?.[0]?.delta?.content || j.choices?.[0]?.message?.content || '';
      if (dt) { ans += dt; entry.answer = ans; if (nd) nd.textContent = ans; }
      if (Array.isArray(j.citations)) entry.citations = j.citations.filter(u => /^https?:\/\//i.test(String(u)));
    };

    try {
      const hdrs = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'Ты краткий и полезный ассистент. Отвечай на языке пользователя.' },
            { role: 'user', content },
          ],
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const b = await res.text().catch(() => '');
        throw new Error(apiError(res.status, b));
      }
      if (!res.body) throw new Error('Пустой поток');

      const rd = res.body.getReader();
      const dec = new TextDecoder();

      while (true) {
        const { done, value } = await rd.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const ls = buf.split(/\r?\n/);
        buf = ls.pop() || '';
        ls.forEach(consume);
      }
      buf += dec.decode();
      if (buf.trim()) consume(buf);

      entry.answer = ans.trim() || 'Пустой ответ.';
      entry.error = '';
    } catch (e) {
      entry.error = humanErr(e);
      if (e.name === 'AbortError') {
        entry.answer = ans.trim();
        if (!entry.answer) entry.error = 'Остановлено.';
      }
    } finally {
      if (nd) nd.classList.remove('is-streaming');
      try { await saveEntry(entry); } catch (e) { showError(`История: ${e.message}`); }
      if (alive) { renderHistory(); controller = null; stopBtn.hidden = true; sendBtn.disabled = false; }
    }
  }

  async function submit() {
    hideError();
    if(sending||controller)return;
    const prompt = input.value.trim() || (attachments.count?'Проанализируй вложения.':'');
    if (!prompt) return input.focus();

    const p = getCurrentProvider();
    if (!p) {
      showError('Нет активных сервисов. Откройте настройки ИИ.');
      return;
    }

    const hasQuery = p.url.includes('{query}');
    const isApiProvider = (p.id === 'perplexity' || p.id === 'chatgpt') && store.state.settings.ai.apiEnabled;

    let content=prompt;
    if(attachments.count){
      if(p.id!=='chatgpt')return showError('Переключитесь на ChatGPT и удалите вложения или отправьте их там.');
      if(isApiProvider&&!store.state.settings.ai.openaiKey)return showError('Укажите ключ OpenAI или отключите режим API.');
      sending=true;
      sendBtn.disabled=true;
      input.readOnly=true;
      form.querySelector('.gs-files').inert=true;
      try{
        content=await attachments.prepare(isApiProvider,prompt);
        if(!isApiProvider){
          input.value='';syncClear();attachments.clear();ctx.toast('Запрос передан ChatGPT');return;
        }
      }catch(e){showError(e.message);return}
      finally{sending=false;sendBtn.disabled=false;input.readOnly=false;form.querySelector('.gs-files').inert=false}
    }
    // API mode (only for OpenAI/Perplexity)
    if (isApiProvider) {
      const entry = {
        id: crypto.randomUUID(),
        provider: p.id,
        mode: 'api',
        prompt,
        answer: '',
        citations: [],
        error: '',
        createdAt: new Date().toISOString(),
      };
      try {
        await saveEntry(entry, false);
        renderHistory();
        input.value = '';
        syncClear();
        form.querySelector('.gs-files').inert=true;
        try{await runApi(entry,content)}finally{form.querySelector('.gs-files').inert=false}
        if(!entry.error)attachments.clear();
        else if(attachments.count){input.value=prompt;syncClear();showError(entry.error)}
      } catch (e) { showError(`Запрос: ${e.message}`); }
      return;
    }

    // Web mode with {query}
    if (hasQuery) {
      const url = buildProviderUrl(p.url, prompt);
      if (!url) {
        showError('Некорректный адрес сервиса');
        return;
      }
      try {
        await chrome.tabs.create({ url });
      } catch {
        window.open(url, '_blank', 'noopener');
      }
      const entry = {
        id: crypto.randomUUID(),
        provider: p.id,
        mode: 'link',
        prompt,
        answer: '',
        citations: [],
        error: '',
        createdAt: new Date().toISOString(),
        displayName: p.title,
      };
      try { await saveEntry(entry, false); renderHistory(); } catch (e) { showError(`История: ${e.message}`); }
      input.value = '';
      syncClear();
      ctx.toast('Открыто в новой вкладке');
      return;
    }

    // Web mode without {query} - open chat, keep text
    const entry = {
      id: crypto.randomUUID(),
      provider: p.id,
      mode: 'link',
      prompt,
      answer: '',
      citations: [],
      error: '',
      createdAt: new Date().toISOString(),
      displayName: p.title,
    };
    const url = p.url;
    try {
      await chrome.tabs.create({ url });
    } catch {
      window.open(url, '_blank', 'noopener');
    }
    try { await saveEntry(entry, false); renderHistory(); } catch (e) { showError(`История: ${e.message}`); }
    // Don't clear input - user may want to copy it
    ctx.toast('Чат открыт. Текст сохранён в поле — можно скопировать кнопкой «Копировать запрос»');
  }

  form.addEventListener('submit', e => { e.preventDefault(); submit(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  input.addEventListener('input', syncClear);

  clearBtn.addEventListener('click', () => {
    input.value = '';
    syncClear();
    hideError();
    input.focus();
  });

  copyBtn.addEventListener('click', async () => {
    const ok = await copyText(input.value);
    ctx.toast(ok ? 'Запрос скопирован' : 'Не удалось скопировать');
  });

  stopBtn.addEventListener('click', () => { if (controller) controller.abort(); });

  historyToggle.addEventListener('click', () => {
    historyCollapsed = !historyCollapsed;
    applyHistoryState();
    store.updateSettings({ ai: { historyCollapsed } }, { source: 'ai' }).catch(() => {});
  });

  const unsub = store.subscribe((r, d) => {
    if (r === 'sync-adopt' || r === 'import') {
      providers = normalizeAiProviders(store.state.settings.ai.providers);
      provider = store.state.settings.ai.provider;
      if (!getEnabledProviders().find(p => p.id === provider)) provider = getEnabledProviders()[0]?.id || '';
      historyCollapsed = store.state.settings.ai.historyCollapsed !== false;
      applyHistoryState();
      renderTabs();
      updateHint();
      renderHistory();
      return;
    }
    if (d.source === 'settings' || d.source === 'ai') {
      providers = normalizeAiProviders(store.state.settings.ai.providers);
      if (!getEnabledProviders().find(p => p.id === provider)) provider = getEnabledProviders()[0]?.id || '';
      historyCollapsed = store.state.settings.ai.historyCollapsed !== false;
      applyHistoryState();
      renderTabs();
      updateHint();
    }
  });

  // Initial load
  providers = normalizeAiProviders(store.state.settings.ai.providers);
  if (!getEnabledProviders().find(p => p.id === provider)) provider = getEnabledProviders()[0]?.id || '';
  applyHistoryState();
  renderTabs();
  updateHint();
  renderHistory();
  syncClear();

  return () => { alive = false; if (controller) controller.abort(); unsub(); };
}