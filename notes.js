import { store } from '../storage.js';

function esc(t) {
  return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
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

export function mount(root, ctx) {
  root.classList.add('notes');
  root.innerHTML = `
    <div class="card-head">
      <h2 class="card-title">Заметки</h2>
      <button class="btn btn-ghost note-new" type="button" data-new title="Создать заметку">+ Новая</button>
    </div>
    <div class="notes-list" data-list role="list" aria-label="Список заметок"></div>
    <div class="notes-toolbar">
      <input class="input note-title" data-title maxlength="200" placeholder="Заголовок" aria-label="Заголовок заметки">
      <div class="segmented" role="group" aria-label="Режим">
        <button class="seg is-active" type="button" data-mode="edit" aria-pressed="true">Редактор</button>
        <button class="seg" type="button" data-mode="preview" aria-pressed="false">Просмотр</button>
      </div>
      <button class="icon-btn note-del" type="button" data-del aria-label="Удалить заметку" title="Удалить заметку">×</button>
    </div>
    <textarea class="input notes-text" data-body placeholder="Markdown: # заголовки, списки, **жирный**" aria-label="Текст заметки"></textarea>
    <div class="notes-preview" data-preview hidden></div>
    <div class="notes-status muted" data-status aria-live="polite"></div>
    <div class="error-box" data-error hidden></div>`;

  const listEl = root.querySelector('[data-list]');
  const titleIn = root.querySelector('[data-title]');
  const bodyIn = root.querySelector('[data-body]');
  const preview = root.querySelector('[data-preview]');
  const status = root.querySelector('[data-status]');
  const errorEl = root.querySelector('[data-error]');

  let activeId = store.state.notes[0]?.id || null;
  let mode = 'edit', pending=false, saving=false, saveTimer=null, alive=true;

  function setStatus(t, err=false){ status.textContent=t; status.classList.toggle('is-error',err); }
  function showErr(m){ errorEl.textContent=m; errorEl.hidden=false; }
  function hideErr(){ errorEl.hidden=true; errorEl.textContent=''; }
  function note(){ return store.state.notes.find(n=>n.id===activeId)||null; }

  function renderList(){
    listEl.replaceChildren();
    const notes = store.state.notes;
    if(!notes.length){
      const p = document.createElement('p');
      p.className = 'notes-empty muted';
      p.textContent = 'Заметок нет. Нажмите «+ Новая».';
      listEl.append(p);
      return;
    }
    for(const n of notes){
      const item = document.createElement('div');
      item.className = 'notes-item' + (n.id === activeId ? ' is-active' : '');
      item.dataset.id = n.id;
      item.setAttribute('role','listitem');

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'notes-item-main';
      main.dataset.select = '';
      const t = document.createElement('span');
      t.className = 'notes-item-title';
      t.textContent = (n.title || '').trim() || 'Без названия';
      const s = document.createElement('span');
      s.className = 'notes-item-snip';
      s.textContent = snip(n.body);
      main.append(t, s);

      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'notes-item-x';
      x.dataset.del = '';
      x.title = 'Удалить заметку';
      x.setAttribute('aria-label', `Удалить заметку «${(n.title || 'Без названия')}»`);
      x.textContent = '×';

      item.append(main, x);
      listEl.append(item);
    }
  }

  function syncActiveItem(){
    if(!activeId) return;
    const item = listEl.querySelector(`.notes-item[data-id="${CSS.escape(activeId)}"]`);
    if(!item) return;
    const t = item.querySelector('.notes-item-title');
    const s = item.querySelector('.notes-item-snip');
    if(t) t.textContent = titleIn.value.trim() || 'Без названия';
    if(s) s.textContent = snip(bodyIn.value);
  }

  function renderAll(){
    const n = note();
    if(!n){
      titleIn.value=''; bodyIn.value=''; preview.hidden=true; bodyIn.hidden=false;
      titleIn.disabled=true; bodyIn.disabled=true;
      setStatus(''); renderList(); return;
    }
    titleIn.disabled=false; bodyIn.disabled=false;
    titleIn.value=n.title; bodyIn.value=n.body;
    if(mode==='preview'){ preview.innerHTML=md(bodyIn.value); preview.hidden=false; bodyIn.hidden=true; }
    else { preview.hidden=true; bodyIn.hidden=false; }
    setStatus('Сохранено'); hideErr(); renderList();
  }

  function sched(){ if(!activeId) return; pending=true; clearTimeout(saveTimer); saveTimer=setTimeout(flush,400); setStatus('Сохранение…'); syncActiveItem(); }
  async function flush(){
    clearTimeout(saveTimer); saveTimer=null; if(!pending||!activeId) return; if(saving){pending=true;return;}
    const id=activeId, t=titleIn.value.slice(0,200), b=bodyIn.value; pending=false; saving=true;
    try { await store.update(d=>{ const n=d.notes.find(x=>x.id===id); if(n){n.title=t;n.body=b;n.updatedAt=new Date().toISOString();} },{source:'notes'}); if(alive&&activeId===id)setStatus('Сохранено'); hideErr(); }
    catch(e){ pending=true; setStatus(`Ошибка: ${e.message}`,true); showErr(`Не удалось сохранить: ${e.message}. Текст остался в поле.`); }
    finally{ saving=false; if(pending&&alive)sched(); }
  }

  async function pick(id){ if(!id||id===activeId)return; await flush(); activeId=id; hideErr(); renderAll(); }
  async function create(){
    await flush();
    const n={id:crypto.randomUUID(),title:'Новая заметка',body:'',updatedAt:new Date().toISOString()};
    try{
      await store.update(d=>d.notes.unshift(n),{source:'notes'});
      activeId=n.id; mode='edit'; hideErr(); renderAll();
      titleIn.focus(); titleIn.select();
    }catch(e){showErr(`Создание: ${e.message}`);}
  }
  async function remove(id){
    const n = store.state.notes.find(x=>x.id===id);
    if(!n) return;
    const index = store.state.notes.findIndex(x=>x.id===id);
    const snapshot = structuredClone(n);
    const wasActive = id === activeId;
    if(wasActive){ clearTimeout(saveTimer); saveTimer=null; pending=false; }
    try{
      await store.update(d=>{ d.notes=d.notes.filter(x=>x.id!==id); },{source:'notes'});
      if(wasActive){
        const rest = store.state.notes;
        activeId = rest[Math.min(index,rest.length-1)]?.id || null;
        renderAll();
      } else {
        renderList();
      }
      ctx.toast('Заметка удалена', {
        action: 'Отменить',
        onAction: async () => {
          try{
            await store.update(d=>{
              if(!d.notes.some(x=>x.id===snapshot.id)) d.notes.splice(Math.min(index,d.notes.length),0,snapshot);
            },{source:'notes'});
            activeId = snapshot.id;
            renderAll();
            ctx.toast('Заметка восстановлена');
          }catch(e){ showErr(`Восстановление: ${e.message}`); }
        },
      });
    }catch(e){showErr(`Удаление: ${e.message}`);}
  }
  function del(){ if(activeId) void remove(activeId); }

  listEl.addEventListener('click',(e)=>{
    const delBtn = e.target.closest('[data-del]');
    if(delBtn){ const item = delBtn.closest('.notes-item'); if(item) void remove(item.dataset.id); return; }
    const selBtn = e.target.closest('[data-select]');
    if(selBtn){ const item = selBtn.closest('.notes-item'); if(item) void pick(item.dataset.id); }
  });

  titleIn.addEventListener('input',sched); bodyIn.addEventListener('input',()=>{sched(); if(mode==='preview')preview.innerHTML=md(bodyIn.value);});
  titleIn.addEventListener('blur',()=>flush()); bodyIn.addEventListener('blur',()=>flush());

  root.querySelectorAll('[data-mode]').forEach(b=>{b.addEventListener('click',async()=>{if(mode===b.dataset.mode)return; await flush(); mode=b.dataset.mode; b.parentNode.querySelectorAll('[data-mode]').forEach(x=>{x.classList.toggle('is-active',x===b);x.setAttribute('aria-pressed',String(x===b));}); if(mode==='edit')bodyIn.focus(); else preview.innerHTML=md(bodyIn.value);});});
  root.querySelector('[data-new]').addEventListener('click',create);
  root.querySelector('[data-del]').addEventListener('click',del);

  const onHide=()=>{if(pending)void flush();};
  const onVis=()=>{if(document.visibilityState==='hidden'&&pending)void flush();};
  window.addEventListener('pagehide',onHide); document.addEventListener('visibilitychange',onVis);

  store.subscribe(r=>{
    if(r==='sync-adopt'||r==='import'){
      clearTimeout(saveTimer);saveTimer=null;pending=false;
      if(!store.state.notes.find(n=>n.id===activeId)) activeId=store.state.notes[0]?.id||null;
      renderAll();
    }
  });
  renderAll();
  return()=>{alive=false;clearTimeout(saveTimer);window.removeEventListener('pagehide',onHide);document.removeEventListener('visibilitychange',onVis);};
}
