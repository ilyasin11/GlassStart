import { store } from '../storage.js';

function esc(t) { return t.replace(/[&<>"]/g, c=>({ '&':'&','<':'<','>':'>','"':'"' }[c])); }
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
    <div class="card-head"><h2 class="card-title">Заметки</h2></div>
    <div class="notes-toolbar">
      <input class="input note-title" data-title maxlength="200" placeholder="Заголовок" aria-label="Заголовок">
      <div class="segmented" role="group" aria-label="Режим">
        <button class="seg is-active" type="button" data-mode="edit" aria-pressed="true">Редактор</button>
        <button class="seg" type="button" data-mode="preview" aria-pressed="false">Просмотр</button>
      </div>
      <button class="icon-btn" type="button" data-new aria-label="Новая заметка" title="Новая">+</button>
      <button class="icon-btn" type="button" data-del aria-label="Удалить заметку" title="Удалить">🗑</button>
    </div>
    <textarea class="input notes-text" data-body placeholder="Markdown: # заголовки, списки, **жирный**" aria-label="Текст заметки"></textarea>
    <div class="notes-preview" data-preview hidden></div>
    <div class="notes-status muted" data-status aria-live="polite"></div>
    <div class="error-box" data-error hidden></div>`;

  const toolbar = root.querySelector('.notes-toolbar');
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

  function renderAll(){
    const n = note();
    if(!n){ titleIn.value=''; bodyIn.value=''; preview.hidden=true; bodyIn.hidden=false; setStatus(''); return; }
    titleIn.value=n.title; bodyIn.value=n.body;
    if(mode==='preview'){ preview.innerHTML=md(bodyIn.value); preview.hidden=false; bodyIn.hidden=true; }
    else { preview.hidden=true; bodyIn.hidden=false; }
    setStatus('Сохранено'); hideErr();
  }

  function sched(){ if(!activeId) return; pending=true; clearTimeout(saveTimer); saveTimer=setTimeout(flush,400); setStatus('Сохранение…'); }
  async function flush(){
    clearTimeout(saveTimer); saveTimer=null; if(!pending||!activeId) return; if(saving){pending=true;return;}
    const id=activeId, t=titleIn.value.slice(0,200), b=bodyIn.value; pending=false; saving=true;
    try { await store.update(d=>{ const n=d.notes.find(x=>x.id===id); if(n){n.title=t;n.body=b;n.updatedAt=new Date().toISOString();} },{source:'notes'}); if(alive&&activeId===id)setStatus('Сохранено'); hideErr(); }
    catch(e){ pending=true; setStatus(`Ошибка: ${e.message}`,true); showErr(`Не удалось сохранить: ${e.message}. Текст остался в поле.`); }
    finally{ saving=false; if(pending&&alive)sched(); }
  }

  async function pick(id){ if(id===activeId)return; await flush(); activeId=id; hideErr(); renderAll(); }
  async function create(){ await flush(); const n={id:crypto.randomUUID(),title:'Новая заметка',body:'',updatedAt:new Date().toISOString()}; try{await store.update(d=>d.notes.unshift(n),{source:'notes'}); activeId=n.id; mode='edit'; hideErr(); renderAll(); titleIn.focus(); titleIn.select(); }catch(e){showErr(`Создание: ${e.message}`);} }
  async function del(){ const n=note(); if(!n)return; if(!confirm(`Удалить «${n.title||'Без названия'}»?`))return; clearTimeout(saveTimer);saveTimer=null;pending=false; const i=store.state.notes.findIndex(x=>x.id===n.id); try{await store.update(d=>d.notes=d.notes.filter(x=>x.id!==n.id),{source:'notes'}); const r=store.state.notes; activeId=r[Math.min(i,r.length-1)]?.id||null; hideErr(); renderAll(); ctx.toast('Удалено'); }catch(e){showErr(`Удаление: ${e.message}`);} }

  titleIn.addEventListener('input',sched); bodyIn.addEventListener('input',()=>{sched(); if(mode==='preview')preview.innerHTML=md(bodyIn.value);});
  titleIn.addEventListener('blur',()=>flush()); bodyIn.addEventListener('blur',()=>flush());

  root.querySelectorAll('[data-mode]').forEach(b=>{b.addEventListener('click',async()=>{if(mode===b.dataset.mode)return; await flush(); mode=b.dataset.mode; b.parentNode.querySelectorAll('[data-mode]').forEach(x=>{x.classList.toggle('is-active',x===b);x.setAttribute('aria-pressed',String(x===b));}); if(mode==='edit')bodyIn.focus(); else preview.innerHTML=md(bodyIn.value);});});
  root.querySelector('[data-new]').addEventListener('click',create);
  root.querySelector('[data-del]').addEventListener('click',del);

  const onHide=()=>{if(pending)void flush();};
  window.addEventListener('pagehide',onHide); document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&pending)void flush();});

  store.subscribe(r=>{if(r==='sync-adopt'||r==='import'){clearTimeout(saveTimer);saveTimer=null;pending=false;renderAll();}});
  renderAll();
  return()=>{alive=false;clearTimeout(saveTimer);window.removeEventListener('pagehide',onHide);document.removeEventListener('visibilitychange',()=>{});};
}