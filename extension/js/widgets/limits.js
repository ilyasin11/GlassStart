import {refreshUsage} from '../usage-controls.js'
import {usageRows} from '../chat-bridge.js'

export function mount(root){
 root.innerHTML=`<div class="card-head"><h2 class="card-title">Лимиты ChatGPT</h2><button class="btn btn-ghost" title="Обновить из ChatGPT" aria-label="Обновить лимиты">↻</button></div>
 <div class="limit-grid"><div class="meter"><b>—</b><small></small></div><div class="limits-list"></div></div><small class="limit-time"></small><p role="status"></p>`
 const get=s=>root.querySelector(s)
 function render(data){
  const list=get('.limits-list')
  list.replaceChildren()
  const rows=usageRows(data?.text)
  const value=rows[0]?.value
  get('.meter').style.setProperty('--level',(value??0)+'%')
  get('b').textContent=rows.length?value+'%':'—'
  get('.meter small').textContent=rows.length?'Осталось':'Нет данных'
  for(const row of rows){
   const line=document.createElement('div')
   const number=document.createElement('strong')
   number.textContent=row.value+'%'
   line.append(row.label,number)
   if(row.reset){
    const time=document.createElement('small')
    time.textContent='◷  Сброс через '+row.reset
    line.append(time)
   }
   list.append(line)
  }
  if(!rows.length)list.textContent='Нажмите ↻ для загрузки лимитов.'
  get('.limit-time').textContent=data?'Обновлено '+new Date(data.time).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Ожидаем данные'
 }
 function change(changes,area){
  if(area==='local'&&changes.usageError)get('p').textContent=changes.usageError.newValue||''
  if(area==='local'&&changes.gsUsage){render(changes.gsUsage.newValue);get('p').textContent=''}
 }
 chrome.storage.onChanged.addListener(change)
 chrome.storage.local.get(['gsUsage','usageError']).then(s=>{render(s.gsUsage);get('p').textContent=s.usageError||''})
 get('button').onclick=()=>refreshUsage(get('button'),get('p'))
 return ()=>chrome.storage.onChanged.removeListener(change)
}