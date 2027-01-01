import {permission,inside,readUsage} from '../chat-bridge.js'

export function mount(root){
 root.innerHTML=`<div class="limit-top"><strong>◎　Лимиты ChatGPT</strong><button class="btn" title="Считать из открытого раздела Использование" aria-label="Обновить лимиты">↻</button></div>
 <div class="limit-grid"><div class="meter"><b>—</b><small>Нет данных</small></div><div class="limits-list"></div></div>
 <small class="limit-time"></small><p role="status"></p>`
 const get=s=>root.querySelector(s)
 function render(data){
  const list=get('.limits-list')
  list.replaceChildren()
  const rows=data?.text?.split('\n')||[]
  const percent=rows[0]?.match(/(\d{1,3}(?:[.,]\d+)?)\s*%/)
  const value=Number(percent?.[1].replace(',','.'))
  get('.meter').style.setProperty('--level',Number.isFinite(value)?Math.min(100,value)+'%':'0%')
  get('b').textContent=percent?.[0]||'—'
  get('.meter small').textContent=percent?(/остал|remaining|left/i.test(rows[0])?'Осталось':/использовано|used/i.test(rows[0])?'Использовано':'По данным GPT'):'Нет данных'
  for(const row of rows){
   const line=document.createElement('div')
   line.textContent=row
   list.append(line)
  }
  if(!rows.length)list.textContent='В ChatGPT откройте «Настройки → Использование». Вернитесь сюда и нажмите ↻.'
  get('.limit-time').textContent=data?'Замер · '+new Date(data.time).toLocaleString('ru-RU'):''
 }
 function change(changes,area){
  if(area==='local'&&changes.gsUsage){render(changes.gsUsage.newValue);get('p').textContent=''}
 }
 chrome.storage.onChanged.addListener(change)
 chrome.storage.local.get('gsUsage').then(s=>render(s.gsUsage))
 get('button').onclick=async()=>{
  try{
   await permission()
   for(const tab of await chrome.tabs.query({url:'https://chatgpt.com/*'})){
    let lines
    try{lines=await inside(tab.id,readUsage)}catch{continue}
    if(lines.length){
     await chrome.storage.local.set({gsUsageTab:tab.id,gsUsage:{text:lines.join('\n'),time:Date.now()}})
     return
    }
   }
   get('p').textContent='Новых данных нет. Проверьте раздел использования в ChatGPT.'
  }catch(e){get('p').textContent=e.message}
 }
 return ()=>chrome.storage.onChanged.removeListener(change)
}