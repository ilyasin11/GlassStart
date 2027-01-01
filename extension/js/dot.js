import {permission,inside,ready,compose,dotState,readUsage} from './chat-bridge.js'
const host=document.createElement('div')
document.body.append(host)
const root=host.attachShadow({mode:'open'})
root.innerHTML=`<link rel="stylesheet" href="css/dot.css">
<div id="pet"><output hidden></output><button id="bot" aria-label="Открыть Dot" title="Dot">
<div class="body"><i></i><i></i><b></b><em></em><em></em></div><div class="head"><div class="visor"></div></div>
<div class="desk"><span></span></div><div class="game">✚ ••</div><small>Zzz</small></button></div>
<section hidden><header><strong>◉　Dot</strong><button id="close" aria-label="Закрыть">×</button></header>
<p id="status"></p><textarea maxlength="4000" placeholder="Что поручить Dot?" aria-label="Задача для Dot"></textarea>
<div><button id="send">Отправить Dot</button><button id="open">Открыть Dot</button></div>
<label>Вкладка с диалогом Dot<select aria-label="Вкладка Dot"></select></label>
<div><button id="reload">Обновить список</button><button id="bind">Привязать чат</button></div>
<hr><strong>Лимиты ChatGPT</strong><p id="usage"></p>
<button id="check">Считать из открытых настроек</button>
<p id="msg" role="status"></p><button id="idle">Снять задачу с виджета</button>
<button id="rest">Припарковать</button></section>`
const $=s=>root.querySelector(s),pet=$('#pet'),panel=$('section'),bubble=$('output')
const facts=['Свет от Солнца идёт до Земли около восьми минут.','У осьминога три сердца.','На Венере звёздные сутки длиннее года.','Первый патент на стереолитографию выдали в 1986 году.']
let state={},pos=0,timer,game=false,working=false
function say(s){clearTimeout(timer);bubble.textContent=s;bubble.hidden=false;timer=setTimeout(()=>bubble.hidden=true,5500)}
const msg=s=>$('#msg').textContent=s
const act=(id,fn)=>$(id).onclick=async()=>{try{msg('');await fn()}catch(e){msg(e.message)}}
async function save(patch){await chrome.storage.local.set(patch);Object.assign(state,patch);render()}
function render(){
 working=state.gsStatus==='busy'||(!!state.gsTask&&state.gsStatus!=='done')
 const text=({done:'Ответ появился в диалоге',busy:'Dot работает',wait:'Нужен ответ',unknown:state.gsTask?'Запрос передан · статус не подтверждён':'Статус недоступен'})[state.gsStatus]||'Нет отслеживаемых задач'
 $('#status').textContent=text+(state.gsTask?' · '+state.gsTask:'')
 $('#usage').textContent=state.gsUsage?state.gsUsage.text+'\n'+new Date(state.gsUsage.time).toLocaleString('ru-RU'):'Откройте ChatGPT → Настройки → Использование, затем нажмите кнопку ниже.'
 $('#rest').textContent=state.gsPark?'Разрешить движение':'Припарковать'
 pet.className=working?'busy':game?'play':'rest'
}
async function tabs(){
 const all=await chrome.tabs.query({url:'https://chatgpt.com/*'})
 $('select').replaceChildren(new Option('Выберите диалог',''))
 for(const tab of all)$('select').add(new Option((tab.title||'ChatGPT')+' · '+new URL(tab.url).pathname,tab.id))
 if(all.some(t=>t.id===state.gsDot?.id))$('select').value=state.gsDot.id
 return all
}
function close(){panel.hidden=true;bubble.hidden=true}
$('#close').onclick=close
$('#bot').onclick=()=>{if(!panel.hidden)return close();panel.hidden=false;bubble.hidden=true;tabs();render()}
$('#bot').onmouseenter=()=>{if(panel.hidden)say(working?$('#status').textContent:facts[Math.floor(Math.random()*facts.length)])}
document.addEventListener('keydown',e=>{if(e.key==='Escape')close()})
act('#reload',tabs)
act('#open',()=>chrome.tabs.create({url:'https://chatgpt.com/dots'}))
act('#bind',async()=>{
 const id=Number($('select').value)
 if(!id)throw Error('Выберите вкладку с открытым диалогом Dot.')
 await permission()
 const tab=await ready(id)
 if(!confirm('Привязать к Dot вкладку «'+tab.title+'»? Убедитесь, что это нужный диалог.'))return
 await save({gsDot:{id,url:tab.url},gsTask:'',gsStatus:'unknown'})
 msg('Диалог привязан. После закрытия вкладки выберите его заново.')
})
act('#send',async()=>{
 const input=$('textarea'),prompt=input.value.trim()
 if(!prompt||!state.gsDot)throw Error('Откройте и привяжите диалог Dot, затем введите задачу.')
 const {id,url}=state.gsDot
 $('#send').disabled=true
 try{
  const tab=await ready(id)
  if(tab.url!==url)throw Error('Вкладка изменилась. Привяжите диалог повторно.')
  await chrome.tabs.update(id,{active:true})
  const result=await inside(id,compose,prompt,[],url)
  if(!result.sent)throw Error('Проверьте отправку во вкладке Dot.')
  input.value=''
  await save({gsTask:prompt.slice(0,110),gsStatus:'unknown'})
  await poll()
 }finally{$('#send').disabled=false}
})
act('#idle',()=>save({gsTask:'',gsStatus:'',gsDot:null}))
act('#rest',()=>save({gsPark:!state.gsPark}))
act('#check',async()=>{
 await permission()
 for(const tab of await tabs()){
  try{
   const lines=await inside(tab.id,readUsage)
   if(lines.length)return save({gsUsageTab:tab.id,gsUsage:{text:lines.join('\n'),time:Date.now()}})
  }catch{}
 }
 msg('Проценты не найдены. Проверьте раздел «Использование» в открытой вкладке ChatGPT.')
})
async function poll(){
 if(!state.gsDot||document.hidden)return
 const {id,url}=state.gsDot
 let status='unknown'
 try{status=await inside(id,dotState,url,state.gsTask)}catch{}
 if(status==='reply')status=state.gsTask?'done':'unknown'
 if(state.gsDot?.id===id&&status!==state.gsStatus)await save({gsStatus:status})
}
const keys=['gsDot','gsTask','gsStatus','gsPark','gsUsage','gsUsageTab']
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area!=='local')return
 for(const k of keys)if(changes[k])state[k]=changes[k].newValue
 render()
})
state=await chrome.storage.local.get(keys)
render();poll()
setInterval(poll,12000)
setInterval(async()=>{
 if(document.hidden||!state.gsUsageTab)return
 try{
  const lines=await inside(state.gsUsageTab,readUsage)
  if(lines.length)await save({gsUsage:{text:lines.join('\n'),time:Date.now()}})
 }catch{}
},60000)
document.addEventListener('visibilitychange',poll)
function move(){
 if(!panel.hidden||document.hidden||pet.matches(':hover'))return
 game=!game;render()
 if(state.gsPark||matchMedia('(prefers-reduced-motion: reduce)').matches||(!working&&game))return
 const target=Math.random()*Math.max(0,innerWidth-105)
 pet.classList.add('run')
 const anim=pet.animate([{left:pos+'px'},{left:target+'px'}],{duration:Math.abs(target-pos)*2+500,easing:'ease-in-out'})
 bubble.style.left=Math.max(0,Math.min(target,innerWidth-260))+"px";pos=target;pet.style.left=pos+'px'
 anim.onfinish=()=>pet.classList.remove('run')
}
setInterval(move,9000)
window.addEventListener('resize',()=>{pos=Math.min(pos,Math.max(0,innerWidth-105));pet.style.left=pos+'px'})
