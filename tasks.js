import { store } from '../storage.js';

const P_LBL = { 3: 'Высокий', 2: 'Средний', 1: 'Низкий' };

export function mount(root, ctx) {
  root.classList.add('tasks');
  root.innerHTML = `
    <div class="card-head"><h2 class="card-title">Задачи</h2></div>
    <form class="task-form">
      <input class="input" type="text" data-text maxlength="500" placeholder="Новая задача…" aria-label="Текст задачи" autocomplete="off">
      <select class="select" data-priority aria-label="Приоритет"><option value="3">Высокий</option><option value="2" selected>Средний</option><option value="1">Низкий</option></select>
      <button class="btn btn-primary" type="submit">Добавить</button>
    </form>
    <div class="filters" role="group" aria-label="Фильтр">
      <button class="chip is-active" type="button" data-filter="all" aria-pressed="true">Все</button>
      <button class="chip" type="button" data-filter="active" aria-pressed="false">Активные</button>
      <button class="chip" type="button" data-filter="done" aria-pressed="false">Выполнено</button>
      <span class="counter" data-counter></span>
    </div>
    <ul class="task-list" data-list aria-label="Список"></ul>
    <div class="error-box" data-error hidden></div>`;

  const form = root.querySelector('form');
  const txt = root.querySelector('[data-text]');
  const pr = root.querySelector('[data-priority]');
  const list = root.querySelector('[data-list]');
  const ctr = root.querySelector('[data-counter]');
  const err = root.querySelector('[data-error]');
  let filter='all';

  function showErr(m){err.textContent=m;err.hidden=false;} function hideErr(){err.hidden=true;err.textContent='';}

  function render(){
    const all=store.state.tasks; const ac=all.filter(t=>!t.done).length, dn=all.length-ac;
    ctr.textContent=`Активных: ${ac} · Готово: ${dn}`;
    const vis=all.filter(t=>filter==='all'?true:filter==='done'?t.done:!t.done).sort((a,b)=>(a.done!==b.done?a.done?1:-1:b.priority-a.priority||String(a.createdAt).localeCompare(b.createdAt)));
    list.replaceChildren();
    if(!vis.length){const li=document.createElement('li');li.className='empty';li.textContent=filter==='all'?'Задач нет':filter==='done'?'Готовых нет':'Активных нет — отлично!';list.append(li);return;}
    for(const t of vis){
      const li=document.createElement('li'); li.className=`task-item prio-${t.priority}${t.done?' is-done':''}`;
      const lab=document.createElement('label'); lab.className='task-check'; lab.title=t.done?'В работу':'Готово';
      const cb=document.createElement('input'); cb.type='checkbox'; cb.checked=t.done; cb.setAttribute('aria-label',`Задача: ${t.text}`);
      const bx=document.createElement('span'); bx.className='check-box'; bx.setAttribute('aria-hidden','true');
      lab.append(cb,bx);
      const tx=document.createElement('span'); tx.className='task-text'; tx.textContent=t.text;
      const dt=document.createElement('span'); dt.className='prio-dot'; dt.title=P_LBL[t.priority]||P_LBL[2];
      const dl=document.createElement('button'); dl.className='task-del'; dl.type='button'; dl.textContent='×'; dl.title='Удалить'; dl.setAttribute('aria-label',`Удалить: ${t.text}`);
      cb.addEventListener('change',async()=>{hideErr();try{await store.update(d=>{const x=d.tasks.find(y=>y.id===t.id);if(x)x.done=cb.checked;},{source:'tasks'});render();}catch(e){cb.checked=t.done;showErr(`Сохранение: ${e.message}`);}});
      dl.addEventListener('click',async()=>{hideErr();try{await store.update(d=>d.tasks=d.tasks.filter(x=>x.id!==t.id),{source:'tasks'});render();ctx.toast('Удалено');}catch(e){showErr(`Удаление: ${e.message}`);}});
      li.append(lab,tx,dt,dl); list.append(li);
    }
  }

  form.addEventListener('submit',async e=>{e.preventDefault();const v=txt.value.trim();if(!v)return txt.focus();const t={id:crypto.randomUUID(),text:v,done:false,priority:Number(pr.value)||2,createdAt:new Date().toISOString()};hideErr();try{await store.update(d=>d.tasks.push(t),{source:'tasks'});txt.value='';txt.focus();render();}catch(e){showErr(`Добавление: ${e.message}`);}});
  root.querySelectorAll('[data-filter]').forEach(b=>{b.addEventListener('click',()=>{filter=b.dataset.filter;root.querySelectorAll('[data-filter]').forEach(x=>{x.classList.toggle('is-active',x===b);x.setAttribute('aria-pressed',String(x===b));});render();});});
  store.subscribe(r=>{if(r==='sync-adopt'||r==='import')render();});
  render();
  return()=>{};
}