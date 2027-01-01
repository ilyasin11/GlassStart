import {permission} from './chat-bridge.js'

export async function refreshUsage(button,output){
 button.disabled=true
 output.textContent='Обновляем лимиты…'
 try{
  await permission()
  const result=await chrome.runtime.sendMessage({type:'usage-refresh'})
  output.textContent=result.error||'Лимиты обновлены'
 }catch(e){output.textContent=e.message}
 finally{button.disabled=false}
}

chrome.storage.onChanged.addListener((changes,area)=>{
 if(area==='local'&&(changes.gsUsage||changes.usageError||changes.usageMinutes))
  document.querySelector('.usage-options')?.dispatchEvent(new Event('usage-update'))
})

export function usageSettings(){
 const box=document.createElement('div')
 box.className='settings-grid usage-options'
 box.innerHTML=`<label class="switch"><input type="checkbox" disabled><span class="switch-track"></span>Обновлять автоматически</label>
 <label class="field"><span class="field-label">Интервал обновления</span><select class="select" disabled>
 <option value="30">30 минут</option><option value="60">1 час</option><option value="120">2 часа</option><option value="240">4 часа</option><option value="360">6 часов</option><option value="720">12 часов</option><option value="1440">24 часа</option></select></label>
 <span class="settings-hint muted"></span><button class="btn" type="button">Обновить сейчас</button><small role="status"></small>`
 const toggle=box.querySelector('input'), interval=box.querySelector('select'), next=box.querySelector('.settings-hint')
 const button=box.querySelector('button'), output=box.querySelector('small')
 async function show(){
  const {usageMinutes=240,usageLastInterval=240}=await chrome.storage.local.get(['usageMinutes','usageLastInterval'])
  toggle.checked=!!usageMinutes
  interval.value=usageMinutes||usageLastInterval
  interval.disabled=!toggle.checked
  toggle.disabled=false
  const alarm=await chrome.runtime.sendMessage({type:'usage-schedule'})
  next.textContent=alarm.next?'Следующее обновление · '+new Date(alarm.next).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Только по кнопке ↻'
 }
 toggle.onchange=interval.onchange=async()=>{
  try{
   if(toggle.checked)await permission()
   const minutes=Number(interval.value)
   await chrome.storage.local.set({usageMinutes:toggle.checked?minutes:0,usageLastInterval:minutes})
   output.textContent=''
  }catch(e){output.textContent=e.message}
  await show()
 }
 box.addEventListener('usage-update',show)
 button.onclick=()=>refreshUsage(button,output)
 show()
 return box
}
