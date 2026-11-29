import { store } from '../storage.js';

const ENGINES = {
  default: { label: 'По умолчанию', url: q => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  google: { label: 'Google', url: q => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  duckduckgo: { label: 'DuckDuckGo', url: q => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
  yandex: { label: 'Яндекс', url: q => `https://yandex.ru/search/?text=${encodeURIComponent(q)}` },
};

function isEditable(t) { return t instanceof HTMLElement && (t.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(t.tagName)); }

async function openInNewTab(url) { try { await chrome.tabs.create({ url }); } catch { window.open(url, '_blank', 'noopener'); } }

export function mount(root, ctx) {
  root.classList.add('search');
  root.innerHTML = `
    <form class="search" role="search">
      <div class="search-bar">
        <svg class="search-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg>
        <input class="search-input" type="search" name="q" autocomplete="off" spellcheck="false" placeholder="Поиск в интернете…" aria-label="Поисковый запрос">
      </div>
      <div class="search-meta">
        <label class="search-engine"><span class="muted">Система</span><select class="select" aria-label="Поисковая система"></select></label>
        <span class="muted hint">«/» — фокус в поле</span>
      </div>
    </form>`;

  const form = root.querySelector('form');
  const input = root.querySelector('.search-input');
  const select = root.querySelector('.select');

  for (const [v, e] of Object.entries(ENGINES)) { const o = document.createElement('option'); o.value = v; o.textContent = e.label; select.append(o); }
  select.value = store.state.settings.searchEngine;
  if (!ENGINES[select.value]) select.value = 'default';

  select.addEventListener('change', () => store.updateSettings({ searchEngine: select.value }, { source: 'search' }).catch(() => ctx.toast('Не удалось сохранить выбор')));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const q = input.value.trim(); if (!q) return input.focus();
    const eng = ENGINES[select.value] || ENGINES.default;
    if (select.value === 'default' && chrome.search?.query) { try { await chrome.search.query({ text: q, disposition: 'CURRENT_TAB' }); return; } catch {} }
    if (select.value === 'default') { window.location.assign(eng.url(q)); return; }
    await openInNewTab(eng.url(q));
  });

  document.addEventListener('keydown', onKeydown);
  function onKeydown(e) { if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key !== '/' && e.code !== 'Slash') return; if (isEditable(e.target) || document.body.classList.contains('settings-open')) return; e.preventDefault(); input.focus(); }

  return () => document.removeEventListener('keydown', onKeydown);
}