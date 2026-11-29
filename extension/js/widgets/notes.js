import { store } from '../storage.js';

const ESC = { '&': '&', '<': '<', '>': '>', '"': '"' };
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ESC[c]);

function md(t) {
  const inline = s => esc(s).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/`([^`]+)`/g,'<code>$1</code>').replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
  const ls = String(t||'').replace(/\r\n/g,'\n').split('\n');
  const out=[]; let list=null, para=[];
  const flushP = ()=>{ if(!para.length) return; out.push(`<p>${para.map(inline).join('<br>')}</p>`); para=[]; };
  const flushL = ()=>{ if(!list) return; out.push(`<ul>${list.map(i=>`<li>${inline(i)}</li>`).join('')}</ul>`); list=null; };
  for(const l of ls){ const t=l.trim(); if(!t){flushP();flushL();continue;}
    const h=t.match(/^(#{1,3})\s+(.*)$/); if(h){flushP();flushL();out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);continue;}
    const b=t.match(/^[-*]\s+(.*)$/); if(b){flushP();if(!list)list=[];list.push(b[1]);continue;}
    flushL(); para.push(t);
  } flushP(); flushL(); return out.join('')||'<p class="muted">Пустая заметка</p>';
}
function snip(b){ return String(b||'').split('\n').map(l=>l.replace(/^#+\s*/,'').replace(/^[-*]\s+/,'').replace(/\*\*/g,'').trim()).find(Boolean)||'Пусто'; }

function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(d);
}

export function mount(root, ctx) {
  root.classList.add('notes');
  root.innerHTML = `
    <div class="card-head"><h2 class="card-title">Заметки</h2></div>
    <form class="notes-form" data-form>
      <input class="input" type="text" data-new-title maxlength="200" placeholder="Заголовок" aria-label="Заголовок новой заметки" autocomplete="off">
      <textarea class="input notes-text" data-new-body rows="3" placeholder="Текст заметки (Markdown). Ctrl+Enter — добавить" aria-label="Текст новой заметки"></textarea>
      <div class="notes-form-actions"><button class="btn btn-primary" type="submit">Добавить</button></div>
    </form>
    <div class="filters"><span class="counter" data-counter></span></div>
    <ul class="task-list notes-list" data-list aria-label="Список заметок"></ul>
    <div class="error-box" data-error hidden></div>`;

  const form = root.querySelector('[data-form]');
  const newTitle = root.querySelector('[data-new-title]');
  const newBody = root.querySelector('[data-new-body]');
  const list = root.querySelector('[data-list]');
  const ctr = root.querySelector('[data-counter]');
  const errEl = root.querySelector('[data-error]');

  let openId = null, mode = 'edit';
  let pending = false, saving = false, failed = false, saveTimer = null, alive = true;
  let ed = null; // { id, titleIn, bodyIn, preview, status, rowTitle, rowSnip }
  let justAddedId = null;

  const showErr = (m) => { errEl.textContent = m; errEl.hidden = false; };
  const hideErr = () => { errEl.hidden = true; errEl.textContent = ''; };
  const getNote = (id) => store.state.notes.find((n) => n.id === id) || null;

  function sched() {
    if (!ed) return;
    pending = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 400);
    ed.status.textContent = 'Сохранение…';
    ed.status.classList.remove('is-error');
  }

  async function flush() {
    clearTimeout(saveTimer); saveTimer = null;
    if (!pending || !ed) return;
    if (saving) return;
    const { id, titleIn, bodyIn, status } = ed;
    const t = titleIn.value.slice(0, 200), b = bodyIn.value;
    pending = false; saving = true; failed = false;
    try {
      await store.update((d) => {
        const n = d.notes.find((x) => x.id === id);
        if (n) { n.title = t; n.body = b; n.updatedAt = new Date().toISOString(); }
      }, { source: 'notes' });
      if (alive && ed && ed.id === id) { status.textContent = 'Сохранено'; status.classList.remove('is-error'); }
      hideErr();
    } catch (e) {
      failed = true; pending = true;
      status.textContent = `Ошибка: ${e.message}`; status.classList.add('is-error');
      showErr(`Не удалось сохранить: ${e.message}. Текст остался в поле.`);
    } finally {
      saving = false;
      if (pending && !failed && alive) sched();
    }
  }

  function buildEditor(n) {
    const wrap = document.createElement('div');
    wrap.className = 'note-editor';

    const titleIn = document.createElement('input');
    titleIn.className = 'input note-title'; titleIn.maxLength = 200;
    titleIn.placeholder = 'Заголовок'; titleIn.setAttribute('aria-label', 'Заголовок'); titleIn.value = n.title || '';

    const modes = document.createElement('div');
    modes.className = 'filters'; modes.setAttribute('role', 'group'); modes.setAttribute('aria-label', 'Режим');
    const mk = (m, text) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip' + (mode === m ? ' is-active' : '');
      b.dataset.mode = m; b.textContent = text; b.setAttribute('aria-pressed', String(mode === m));
      return b;
    };
    const bEdit = mk('edit', 'Редактор'), bPrev = mk('preview', 'Просмотр');
    modes.append(bEdit, bPrev);

    const bodyIn = document.createElement('textarea');
    bodyIn.className = 'input notes-text';
    bodyIn.placeholder = 'Markdown: # заголовки, списки, **жирный**';
    bodyIn.setAttribute('aria-label', 'Текст заметки'); bodyIn.value = n.body || '';

    const preview = document.createElement('div');
    preview.className = 'notes-preview';

    const status = document.createElement('div');
    status.className = 'notes-status muted'; status.setAttribute('aria-live', 'polite'); status.textContent = 'Сохранено';

    const applyMode = () => {
      const isPrev = mode === 'preview';
      bodyIn.hidden = isPrev; preview.hidden = !isPrev;
      if (isPrev) preview.innerHTML = md(bodyIn.value);
      [bEdit, bPrev].forEach((b) => {
        const on = b.dataset.mode === mode;
        b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on));
      });
    };
    [bEdit, bPrev].forEach((b) => b.addEventListener('click', async () => {
      if (mode === b.dataset.mode) return;
      await flush(); mode = b.dataset.mode; applyMode();
      if (mode === 'edit') bodyIn.focus();
    }));

    wrap.append(titleIn, modes, bodyIn, preview, status);
    applyMode();
    return { wrap, titleIn, bodyIn, preview, status };
  }

  function render() {
    ed = null;
    const notes = [...store.state.notes].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    ctr.textContent = `Заметок: ${notes.length}`;
    list.replaceChildren();
    if (!notes.length) {
      const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'Заметок нет';
      list.append(li); return;
    }
    for (const n of notes) {
      const li = document.createElement('li');
      li.className = 'note-item' + (n.id === openId ? ' is-open' : '') + (n.id === justAddedId ? ' is-new' : '');

      const row = document.createElement('div');
      row.className = 'note-row'; row.setAttribute('role', 'button'); row.tabIndex = 0;
      row.setAttribute('aria-expanded', String(n.id === openId));

      const title = document.createElement('span'); title.className = 'task-text'; title.textContent = n.title || 'Без названия';
      const snipEl = document.createElement('span'); snipEl.className = 'note-snip muted'; snipEl.textContent = snip(n.body);
      const date = document.createElement('span'); date.className = 'note-date muted'; date.textContent = fmtDate(n.updatedAt);
      const del = document.createElement('button');
      del.className = 'task-del'; del.type = 'button'; del.textContent = '×'; del.title = 'Удалить';
      del.setAttribute('aria-label', `Удалить: ${n.title || 'Без названия'}`);
      del.addEventListener('click', (event) => { event.stopPropagation(); remove(n); });

      row.append(title, snipEl, date, del);
      row.addEventListener('click', () => toggle(n.id));
      row.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(n.id); }
      });
      li.append(row);

      if (n.id === openId) {
        const e = buildEditor(n);
        li.append(e.wrap);
        ed = { id: n.id, titleIn: e.titleIn, bodyIn: e.bodyIn, preview: e.preview, status: e.status, rowTitle: title, rowSnip: snipEl };
        e.titleIn.addEventListener('input', () => { title.textContent = e.titleIn.value || 'Без названия'; sched(); });
        e.bodyIn.addEventListener('input', () => {
          snipEl.textContent = snip(e.bodyIn.value); sched();
        });
        e.titleIn.addEventListener('blur', () => flush());
        e.bodyIn.addEventListener('blur', () => flush());
      }
      list.append(li);
    }
    if (justAddedId !== null) justAddedId = null;
  }

  async function toggle(id) {
    await flush();
    openId = openId === id ? null : id; mode = 'edit'; hideErr(); render();
    if (ed) ed.bodyIn.focus();
  }

  async function remove(n) {
    const msg = `Удалить «${n.title || 'Без названия'}»?`;
    const ok = await ctx.confirm(msg, { title: 'Удаление заметки', okText: 'Удалить', danger: true });
    if (!ok) return;
    clearTimeout(saveTimer); saveTimer = null; pending = false; hideErr();
    try {
      await store.update((d) => { d.notes = d.notes.filter((x) => x.id !== n.id); }, { source: 'notes' });
      if (openId === n.id) openId = null;
      render(); ctx.toast('Удалено');
    } catch (e) { showErr(`Удаление: ${e.message}`); }
  }

  newTitle.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); newBody.focus(); }
  });
  newBody.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); form.requestSubmit(); }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = newTitle.value.trim();
    const body = newBody.value.replace(/\s+$/, '');
    if (!title && !body.trim()) { newTitle.focus(); return; }
    await flush();
    const note = {
      id: crypto.randomUUID(),
      title: (title || snip(body)).slice(0, 200),
      body,
      updatedAt: new Date().toISOString(),
    };
    hideErr();
    try {
      await store.update((d) => d.notes.unshift(note), { source: 'notes' });
      newTitle.value = ''; newBody.value = '';
      justAddedId = note.id;
      render();
      newTitle.focus();
    } catch (e) { showErr(`Создание: ${e.message}`); }
  });

  const onHide = () => { if (pending) void flush(); };
  const onVis = () => { if (document.visibilityState === 'hidden' && pending) void flush(); };
  window.addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', onVis);

  store.subscribe((reason) => {
    if (reason === 'sync-adopt' || reason === 'import') {
      clearTimeout(saveTimer); saveTimer = null; pending = false;
      if (openId && !getNote(openId)) openId = null;
      render();
    }
  });

  render();
  return () => {
    alive = false; clearTimeout(saveTimer);
    window.removeEventListener('pagehide', onHide);
    document.removeEventListener('visibilitychange', onVis);
  };
}