import { store } from '../storage.js';

const PROVIDER_LABEL = { chatgpt: 'ChatGPT', perplexity: 'Perplexity', leo: 'Leo' };
const PROVIDER_URL = {
  perplexity: q => `https://www.perplexity.ai/search?q=${encodeURIComponent(q)}`,
  chatgpt: q => `https://chatgpt.com/?q=${encodeURIComponent(q)}`,
};

function timeOf(iso) { try { return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return ''; } }

function apiError(status, body) {
  if (status === 401 || status === 403) return 'Неверный API-ключ или нет доступа. Проверьте настройки.';
  if (status === 429) return 'Превышен лимит запросов. Попробуйте позже.';
  if (status >= 500) return `Сервер недоступен (HTTP ${status}).`;
  let d = ''; try { const p = JSON.parse(body); d = p?.error?.message || p?.message || ''; } catch {}
  return `Ошибка API (HTTP ${status})${d ? `: ${d.slice(0,200)}` : ''}`;
}

async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch { try { const a = document.createElement('textarea'); a.value = t; a.style.position='fixed'; a.style.opacity='0'; document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; } catch { return false; } } }

export function mount(root, ctx) {
  root.classList.add('ai-search');
  root.innerHTML = `
    <div class="ai-tabs" role="tablist" aria-label="Провайдер ИИ">
      <button class="ai-tab" role="tab" data-provider="perplexity" aria-selected="false">Perplexity</button>
      <button class="ai-tab" role="tab" data-provider="chatgpt" aria-selected="false">ChatGPT</button>
      <button class="ai-tab" role="tab" data-provider="leo" aria-selected="false">Leo</button>
    </div>
    <form class="ai-form">
      <textarea class="input ai-input" data-input maxlength="4000" rows="2" placeholder="Спросите что-нибудь… Enter — отправить, Shift+Enter — перенос" aria-label="Запрос к ИИ"></textarea>
      <div class="ai-actions">
        <span class="muted hint" data-hint></span>
        <button class="btn btn-primary" type="submit" data-send>Отправить</button>
        <button class="btn btn-danger" type="button" data-stop hidden>Стоп</button>
      </div>
    </form>
    <div class="error-box" data-error hidden></div>
    <div class="ai-hint" data-leo-hint hidden>Откройте Leo вручную через боковую панель Brave (Alt+L или значок слева). Для локального ответа настройте endpoint в настройках.</div>
    <div class="ai-history" data-history aria-live="polite"></div>`;

  const form = root.querySelector('.ai-form');
  const input = root.querySelector('[data-input]');
  const historyEl = root.querySelector('[data-history]');
  const errorEl = root.querySelector('[data-error]');
  const hintEl = root.querySelector('[data-hint]');
  const leoHintEl = root.querySelector('[data-leo-hint]');
  const sendBtn = root.querySelector('[data-send]');
  const stopBtn = root.querySelector('[data-stop]');
  const tabButtons = [...root.querySelectorAll('[data-provider]')];

  let provider = store.state.settings.ai.provider;
  if (!['perplexity','chatgpt','leo'].includes(provider)) provider = 'perplexity';
  let controller = null, alive = true;

  function showError(m) { errorEl.textContent = m; errorEl.hidden = false; }
  function hideError() { errorEl.hidden = true; errorEl.textContent = ''; }

  function renderTabs() {
    const apiEn = store.state.settings.ai.apiEnabled;
    const leoEp = store.state.settings.ai.leoEndpoint?.trim();
    tabButtons.forEach(b => {
      const act = b.dataset.provider === provider;
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-selected', String(act));
      if (b.dataset.provider === 'leo') {
        b.disabled = !leoEp;
        b.title = leoEp ? 'Локальная модель через Ollama' : 'Задайте endpoint в настройках (по умолчанию http://localhost:11434/v1/chat/completions)';
      }
    });
    const isLeo = provider === 'leo';
    leoHintEl.hidden = !isLeo || !!leoEp;
    hintEl.textContent = isLeo ? (leoEp ? 'Ответ появится в карточке' : 'Настройте endpoint для локального ответа') : 'Откроется новая вкладка';
  }

  function buildEntry(e) {
    const art = document.createElement('article');
    art.className = `ai-entry${e.error ? ' is-error' : ''}`;
    const head = document.createElement('header'); head.className = 'ai-entry-head';
    const badge = document.createElement('span'); badge.className = 'badge'; badge.textContent = PROVIDER_LABEL[e.provider] || e.provider;
    const tm = document.createElement('time'); tm.className = 'muted'; tm.dateTime = e.createdAt; tm.textContent = `${timeOf(e.createdAt)} · ${e.mode === 'api' ? 'API' : 'ссылка'}`;
    const acts = document.createElement('div'); acts.className = 'ai-entry-actions';
    if (e.answer) { const cb = document.createElement('button'); cb.className = 'mini-btn'; cb.type='button'; cb.textContent='Копировать'; cb.addEventListener('click', async()=>{ const ok=await copyText(e.answer); ctx.toast(ok?'Скопировано':'Не удалось'); }); acts.append(cb); }
    const ol = document.createElement('a'); ol.className = 'mini-btn'; ol.href = PROVIDER_URL[e.provider] ? PROVIDER_URL[e.provider](e.prompt) : '#'; ol.target='_blank'; ol.rel='noopener noreferrer'; ol.textContent='Открыть'; ol.title=`Открыть в ${PROVIDER_LABEL[e.provider]}`; acts.append(ol);
    head.append(badge, tm, acts);
    const pr = document.createElement('p'); pr.className = 'ai-prompt'; pr.textContent = e.prompt;
    const an = document.createElement('p'); an.className = 'ai-answer'; an.dataset.answerId = e.id;
    if (e.answer) an.textContent = e.answer;
    else if (e.mode === 'link') { an.classList.add('muted'); an.textContent = 'Открыто в новой вкладке — ответ на сайте.'; }
    else an.textContent = 'Ожидание…';
    art.append(head, pr, an);
    if (e.error) { const er = document.createElement('div'); er.className='error-box'; er.textContent=e.error; art.append(er); }
    if (e.citations?.length) { const ul=document.createElement('ul'); ul.className='ai-citations'; e.citations.slice(0,8).forEach(u=>{ const li=document.createElement('li'); const a=document.createElement('a'); a.href=u; a.target='_blank'; a.rel='noopener noreferrer'; a.textContent=u.replace(/^https?:\/\//,'').slice(0,80); li.append(a); ul.append(li); }); art.append(ul); }
    return art;
  }

  function renderHistory() {
    historyEl.replaceChildren();
    const items = [...store.state.aiHistory].reverse();
    if (!items.length) { const p=document.createElement('p'); p.className='ai-empty'; p.textContent='История пуста. Задайте вопрос.'; historyEl.append(p); return; }
    items.forEach(e => historyEl.append(buildEntry(e)));
  }

  function ansNode(id) { return historyEl.querySelector(`[data-answer-id="${CSS.escape(id)}"]`); }

  async function saveEntry(e, rep=true) {
    await store.update(d=>{ if(rep) d.aiHistory=d.aiHistory.filter(i=>i.id!==e.id); d.aiHistory.push({id:e.id,provider:e.provider,mode:e.mode,prompt:e.prompt,answer:e.answer,citations:e.citations||[],error:e.error||'',createdAt:e.createdAt}); if(d.aiHistory.length>20) d.aiHistory=d.aiHistory.slice(-20); }, {source:'ai'});
  }

  function humanErr(e) { if(e.name==='AbortError') return ''; if(e instanceof TypeError) return 'Нет связи с API. Проверьте интернет и разрешения.'; return e.message||'Ошибка API'; }

  async function runApi(entry) {
    const s = store.state.settings.ai;
    const isLeo = entry.provider === 'leo';
    const endpoint = isLeo ? s.leoEndpoint : (entry.provider==='chatgpt' ? 'https://api.openai.com/v1/chat/completions' : 'https://api.perplexity.ai/chat/completions');
    const key = isLeo ? '' : (entry.provider==='chatgpt' ? s.openaiKey : s.perplexityKey);
    const model = isLeo ? s.leoModel : (entry.provider==='chatgpt' ? s.openaiModel : s.perplexityModel);

    controller = new AbortController();
    stopBtn.hidden = false; sendBtn.disabled = true;
    const nd = ansNode(entry.id); if(nd){ nd.textContent=''; nd.classList.add('is-streaming'); }

    let buf='', ans='';
    const consume = line => { const t=line.trim(); if(!t.startsWith('data:')) return; const d=t.slice(5).trim(); if(!d||d==='[DONE]') return; let j; try{j=JSON.parse(d);}catch{return;} const dt=j.choices?.[0]?.delta?.content||j.choices?.[0]?.message?.content||''; if(dt){ans+=dt; entry.answer=ans; if(nd) nd.textContent=ans;} if(Array.isArray(j.citations)) entry.citations=j.citations.filter(u=>/^https?:\/\//i.test(String(u))); };

    try {
      const hdrs = { 'Content-Type': 'application/json' };
      if (!isLeo && key) hdrs.Authorization = `Bearer ${key}`;
      const res = await fetch(endpoint, { method:'POST', headers:hdrs, body:JSON.stringify({model,messages:[{role:'system',content:'Ты краткий и полезный ассистент. Отвечай на языке пользователя.'},{role:'user',content:entry.prompt}],stream:true}), signal:controller.signal });
      if(!res.ok){ const b=await res.text().catch(()=>''); throw new Error(apiError(res.status,b)); }
      if(!res.body) throw new Error('Пустой поток');
      const rd=res.body.getReader(), dec=new TextDecoder();
      while(true){ const {done,value}=await rd.read(); if(done)break; buf+=dec.decode(value,{stream:true}); const ls=buf.split(/\r?\n/); buf=ls.pop()||''; ls.forEach(consume); }
      buf+=dec.decode(); if(buf.trim()) consume(buf);
      entry.answer=ans.trim()||'Пустой ответ.'; entry.error='';
    } catch (e) {
      entry.error = humanErr(e);
      if(e.name==='AbortError'){ entry.answer=ans.trim(); if(!entry.answer) entry.error='Остановлено.'; }
    } finally {
      if(nd) nd.classList.remove('is-streaming');
      try{await saveEntry(entry);}catch(e){showError(`История: ${e.message}`);}
      if(alive){renderHistory(); controller=null; stopBtn.hidden=true; sendBtn.disabled=false;}
    }
  }

  async function submit() {
    hideError();
    const prompt = input.value.trim(); if(!prompt) return input.focus();
    if (provider !== 'leo' && !store.state.settings.ai.apiEnabled) {
      // Link mode for Perplexity/ChatGPT
      const url = PROVIDER_URL[provider](prompt);
      try { await chrome.tabs.create({ url }); } catch { window.open(url,'_blank','noopener'); }
      const e = { id:crypto.randomUUID(), provider, mode:'link', prompt, answer:'', citations:[], error:'', createdAt:new Date().toISOString() };
      try { await saveEntry(e,false); renderHistory(); } catch(e){ showError(`История: ${e.message}`); }
      input.value=''; ctx.toast('Открыто в новой вкладке'); return;
    }

    // Leo or API mode
    if (provider === 'leo') {
      const ep = store.state.settings.ai.leoEndpoint?.trim();
      if (!ep) { showError('Не задан endpoint для Leo. Откройте настройки и укажите URL (например, http://localhost:11434/v1/chat/completions).'); return; }
    } else {
      const key = provider==='chatgpt' ? store.state.settings.ai.openaiKey : store.state.settings.ai.perplexityKey;
      if (!key) { showError(`Ключ ${PROVIDER_LABEL[provider]} не задан. Включите API в настройках или переключитесь на другой провайдер.`); return; }
    }

    const e = { id:crypto.randomUUID(), provider, mode:'api', prompt, answer:'', citations:[], error:'', createdAt:new Date().toISOString() };
    try { await saveEntry(e,false); renderHistory(); input.value=''; runApi(e); } catch(e){ showError(`Запрос: ${e.message}`); }
  }

  form.addEventListener('submit', e=>{ e.preventDefault(); submit(); });
  input.addEventListener('keydown', e=>{ if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit();} });
  stopBtn.addEventListener('click',()=>{ if(controller)controller.abort(); });

  tabButtons.forEach(b=>{ b.addEventListener('click',()=>{ provider=b.dataset.provider; renderTabs(); store.updateSettings({ai:{provider}},{source:'ai'}).catch(()=>ctx.toast('Не сохранено')); input.focus(); }); });

  const unsub = store.subscribe((r,d)=>{
    if(r==='sync-adopt'||r==='import'){ provider=store.state.settings.ai.provider; if(!['perplexity','chatgpt','leo'].includes(provider)) provider='perplexity'; renderTabs(); renderHistory(); return; }
    if(d.source==='settings'||d.source==='ai'){ const apiEn=store.state.settings.ai.apiEnabled; const leoEp=store.state.settings.ai.leoEndpoint?.trim(); if(provider==='leo'&&!leoEp) provider='perplexity'; renderTabs(); }
  });

  renderTabs(); renderHistory();
  return ()=>{ alive=false; if(controller)controller.abort(); unsub(); };
}