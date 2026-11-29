import { store } from '../storage.js';
import { faviconUrl, hostOf, normalizeUrl } from '../utils.js';

export function mount(root, ctx) {
  root.classList.add('links');
  root.innerHTML = `
    <div class="card-head"><h2 class="card-title">Быстрые ссылки</h2><button class="btn btn-ghost" type="button" data-add>+ Добавить</button></div>
    <div class="links-grid" data-grid></div>
    <form class="inline-form" data-form hidden>
      <input class="input" data-title maxlength="80" placeholder="Название" aria-label="Название">
      <input class="input" data-url maxlength="2048" placeholder="https://example.com" aria-label="URL" inputmode="url">
      <button class="btn btn-primary" type="submit" data-submit>Добавить</button>
      <button class="btn btn-ghost" type="button" data-cancel>Отмена</button>
    </form>
    <div class="error-box" data-error hidden></div>`;

  const grid = root.querySelector('[data-grid]');
  const form = root.querySelector('[data-form]');
  const tIn = root.querySelector('[data-title]');
  const uIn = root.querySelector('[data-url]');
  const sub = root.querySelector('[data-submit]');
  const err = root.querySelector('[data-error]');
  let editId=null, dragId=null;

  function showErr(m){err.textContent=m;err.hidden=false;} function hideErr(){err.hidden=true;err.textContent='';}
  function openForm(l=null){hideErr();editId=l?.id||null;tIn.value=l?.title||'';uIn.value=l?.url||'';sub.textContent=l?'Сохранить':'Добавить';form.hidden=false;tIn.focus();tIn.select();}
  function closeForm(){editId=null;form.hidden=true;form.reset();hideErr();}

  function render(){
    grid.replaceChildren();
    store.state.links.forEach((l,i)=>{
      const tile=document.createElement('div'); tile.className='link-tile'; tile.draggable=true; tile.dataset.id=l.id; tile.title=`${l.title}\nAlt+←/→ — двигать`;
      const a=document.createElement('a'); a.className='link-main'; a.href=l.url; a.target='_blank'; a.rel='noopener noreferrer';
      const ic=document.createElement('span'); ic.className='link-icon';
      const img=document.createElement('img'); img.alt=''; img.width=16; img.height=16; img.loading='lazy'; img.referrerPolicy='no-referrer';
      const fb=document.createElement('span'); fb.className='link-fallback'; fb.hidden=true; fb.textContent=(l.title||hostOf(l.url))[0].toUpperCase();
      const src=faviconUrl(l.url); if(src){img.src=src;img.onerror=()=>{img.hidden=true;fb.hidden=false;}}else{img.hidden=true;fb.hidden=false;}
      ic.append(img,fb);
      const tx=document.createElement('div'); tx.className='link-text';
      const tt=document.createElement('span'); tt.className='link-title'; tt.textContent=l.title;
      const ht=document.createElement('span'); ht.className='link-host'; ht.textContent=hostOf(l.url);
      tx.append(tt,ht); a.append(ic,tx);
      const acts=document.createElement('div'); acts.className='tile-actions';
      const eb=document.createElement('button'); eb.className='mini-btn'; eb.type='button'; eb.textContent='✎'; eb.setAttribute('aria-label',`Изменить ${l.title}`); eb.onclick=()=>openForm(l);
      const db=document.createElement('button'); db.className='mini-btn'; db.type='button'; db.textContent='✕'; db.setAttribute('aria-label',`Удалить ${l.title}`); db.onclick=async()=>{const index=i;const snapshot={...l};try{await store.update(d=>d.links=d.links.filter(x=>x.id!==l.id),{source:'links'});if(editId===l.id)closeForm();render();ctx.toast('Ссылка удалена',{action:'Отменить',onAction:async()=>{try{await store.update(d=>{if(!d.links.some(x=>x.id===snapshot.id))d.links.splice(Math.min(index,d.links.length),0,snapshot);},{source:'links'});render();ctx.toast('Ссылка восстановлена');}catch(e){showErr(`Восстановление: ${e.message}`);}}});}catch(e){showErr(`Удаление: ${e.message}`);}};
      acts.append(eb,db); tile.append(a,acts);
      tile.addEventListener('dragstart',e=>{dragId=l.id;tile.classList.add('is-dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',l.id);});
      tile.addEventListener('dragend',()=>{dragId=null;tile.classList.remove('is-dragging');grid.querySelectorAll('.is-drop-target').forEach(x=>x.classList.remove('is-drop-target'));});
      tile.addEventListener('dragover',e=>{if(!dragId||dragId===l.id)return;e.preventDefault();e.dataTransfer.dropEffect='move';grid.querySelectorAll('.is-drop-target').forEach(x=>x.classList.remove('is-drop-target'));tile.classList.add('is-drop-target');});
      tile.addEventListener('drop',async e=>{e.preventDefault();tile.classList.remove('is-drop-target');if(!dragId||dragId===l.id)return;const ids=store.state.links.map(x=>x.id);const f=ids.indexOf(dragId),t=ids.indexOf(l.id);if(f<0||t<0)return;const [m]=ids.splice(f,1);ids.splice(t,0,m);dragId=null;await store.update(d=>{const m=new Map(d.links.map(x=>[x.id,x]));d.links=ids.map(id=>m.get(id)).filter(Boolean);},{source:'links'});render();});
      tile.addEventListener('keydown',e=>{if(!e.altKey||(e.key!=='ArrowLeft'&&e.key!=='ArrowRight'))return;e.preventDefault();const d=e.key==='ArrowLeft'?-1:1;const ni=i+d;if(ni<0||ni>=store.state.links.length)return;const ids=store.state.links.map(x=>x.id);[ids[i],ids[ni]]=[ids[ni],ids[i]];store.update(d=>{const m=new Map(d.links.map(x=>[x.id,x]));d.links=ids.map(id=>m.get(id)).filter(Boolean);},{source:'links'});});
      grid.append(tile);
    });
  }

  root.querySelector('[data-add]').onclick=()=>openForm();
  root.querySelector('[data-cancel]').onclick=closeForm;
  form.onsubmit=async e=>{e.preventDefault();hideErr();let u;try{u=normalizeUrl(uIn.value);}catch(e){showErr(e.message);uIn.focus();return;}const t=tIn.value.trim()||hostOf(u);const l={id:editId||crypto.randomUUID(),title:t,url:u};const was=!!editId;try{await store.update(d=>{const i=d.links.findIndex(x=>x.id===l.id);if(i>=0)d.links[i]=l;else d.links.push(l);},{source:'links'});closeForm();render();ctx.toast(was?'Обновлено':'Добавлено');}catch(e){showErr(`Сохранение: ${e.message}`);}};
  form.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();closeForm();}};
  store.subscribe(r=>{if(r==='sync-adopt'||r==='import'){closeForm();render();}});
  render();
  return()=>{};
}