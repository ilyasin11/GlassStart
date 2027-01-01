import {nextFact} from './fact-deck.js'
import {refreshUsage} from './usage-controls.js'
import {permission,inside,ready,compose,usageRows} from './chat-bridge.js'
const host=document.createElement('div')
host.className='orbit-pet'
document.body.append(host)
const root=host.attachShadow({mode:'open'})
root.innerHTML=`<link rel="stylesheet" href="css/dot.css">
<div class="station"><div class="screen">✧</div><div class="plant">☘</div></div><div class="bed"><b></b></div><div id="pet"><span id="activity" hidden></span><output hidden></output><button id="bot" aria-label="Открыть Dot">
<div class="body"><i></i><i></i><b></b><em></em><em></em></div><div class="head"><div class="visor"></div></div>
<div class="sign"></div><div class="game">✚ ••</div><small>Zzz</small></button></div>
<section hidden><header><img src="icons/48.png" width="28" alt=""><strong>DOT</strong><span id="badge"></span><button id="gear" aria-label="Настройки Dot">⚙</button><button id="close" aria-label="Закрыть">×</button></header>
<article><aside><b id="stage"></b><span id="title"></span><progress max="1"></progress><small id="elapsed"></small></aside></article>
<main><button hidden id="result"></button><button id="add">＋　Поставить задачу Dot</button>
<form hidden><textarea maxlength="4000" placeholder="Что поручить Dot?" aria-label="Задача для Dot"></textarea>
<button type="button" id="send">Отправить Dot</button></form>
<footer hidden><button id="open">Открыть Dot</button>
<label>Вкладка с диалогом Dot<select aria-label="Вкладка Dot"></select></label>
<div><button id="reload">Обновить список</button><button id="bind">Привязать чат</button></div>
<hr><strong>Лимиты ChatGPT</strong><p id="usage"></p>
<button id="check">Обновить лимиты</button>
<button id="idle">Снять задачу и отвязать чат</button>
<button id="rest">Припарковать</button></footer>
<p id="msg" role="status"></p><a id="source" target="_blank" rel="noopener noreferrer" hidden>Источник факта · Википедия ↗</a><ol></ol><button id="all">Все задачи →</button></main></section>`
const $=s=>root.querySelector(s),pet=$('#pet'),panel=$('section'),bubble=$('output')
root.append(bubble)
let state={},speech=0,working=false,phase=0,previous,travel,alarm
function positionBubble(){
 const head=$('.head').getBoundingClientRect()
 const center=head.left+head.width/2
 const width=bubble.offsetWidth
 const x=Math.max(8,Math.min(center-width/2,innerWidth-width-8))
 bubble.style.left=x+'px'
 bubble.style.bottom=(innerHeight-head.top+18)+'px'
 bubble.style.setProperty('--tip',(center-x)+'px')
}
function resultKey(){
 return JSON.stringify([state.gsDot?.url,state.gsTaskStart,state.gsTask])
}
function viewed(){
 return state.gsStatus==='done'&&state.gsViewed===resultKey()
}
async function say(){
 const request=++speech
 const showStatus=!viewed()&&(state.gsTask||working||state.gsStatus==='done')
 if(showStatus)bubble.textContent=$('#stage').textContent+' · '+(state.gsTask||'Dot')
 else{
  const [month,fact]=await nextFact()
  if(request!==speech||!panel.hidden||!$('#bot').matches(':hover'))return
  bubble.textContent=fact
  const link=$('#source')
  link.href='https://ru.wikipedia.org/wiki/Проект:Знаете_ли_вы/Архив_рубрики/'+month
  link.hidden=false
 }
 bubble.hidden=false
 positionBubble()
}
const msg=s=>$('#msg').textContent=s
const act=(id,fn)=>$(id).onclick=async()=>{try{msg('');await fn()}catch(e){msg(e.message)}}
async function save(patch){await chrome.storage.local.set(patch);Object.assign(state,patch);render()}
function render(){
 working=['busy','wait'].includes(state.gsStatus)
 const status=state.gsStatus
 const label=viewed()?'Свободен':({done:'Ответ готов',busy:'Работает',wait:'Ждёт ответа'})[status]||(state.gsTask?'Статус неизвестен':'Свободен')
 const activity=$('#activity')
 activity.hidden=viewed()||!(working||status==='done')
 activity.textContent=label
 activity.dataset.status=status
 $('#result').hidden=!state.gsDot||(!state.gsTask&&!working)
 $('#result').textContent=viewed()?'Открыть последний ответ →':status==='done'?'Посмотреть результат →':status==='wait'?'Ответить Dot →':'Открыть задачу →'
 $('#badge').textContent=label
 $('#stage').textContent=viewed()?'Чем помочь?':status==='busy'?'Выполняю задачу':state.gsTask?label:'Чем помочь?'
 $('#title').textContent=viewed()?'Поставьте новую задачу':state.gsTask||(state.gsDot?'Поставьте новую задачу':'Привяжите чат в настройках')
 const bar=$('progress')
 bar.hidden=viewed()||!['busy','done'].includes(status)
 if(status==='done')bar.value=1
 else bar.removeAttribute('value')
 const started=state.gsTaskStart
 $('#elapsed').textContent=started&&status==='busy'?'◷  В работе '+Math.floor((Date.now()-started)/60000)+' мин':''
 const items=[...(state.gsTask?[{name:state.gsTask,status}]:[]),...(state.gsHistory||[]).filter((t,i)=>i||t.name!==state.gsTask)]
 const list=$('ol')
 list.replaceChildren()
 for(const item of items.slice(0,expanded?items.length:3)){
  const li=document.createElement('li')
  const name=document.createElement('span')
  name.textContent=item.name
  li.title=item.name
  li.dataset.status=item.status
  li.append(name,({done:'✓',busy:'◌',wait:'?',unknown:'…',archived:'–'})[item.status]||'○')
  list.append(li)
 }
 $('#all').hidden=items.length<=3
 $('#all').textContent=expanded?'Свернуть ↑':'Все задачи →'
 $('#usage').textContent=usageRows(state.gsUsage?.text).map(r=>r.label+' · осталось '+r.value+'%').join('\n')||'Нажмите «Обновить лимиты».'
 $('#rest').textContent=state.gsPark?'Разрешить движение':'Припарковать'
 const signal=[viewed(),state.gsStatus,state.gsTask,state.gsPark].join('|')
 if(!bubble.hidden){if(signal!==previous){previous=signal;say()}return}
 if(signal!==previous){previous=signal;phase=0;cycle()}
}
async function tabs(){
 const all=await chrome.tabs.query({url:'https://chatgpt.com/*'})
 $('select').replaceChildren(new Option('Выберите диалог',''))
 for(const tab of all)$('select').add(new Option((tab.title||'ChatGPT')+' · '+new URL(tab.url).pathname,tab.id))
 if(all.some(t=>t.id===state.gsDot?.id))$('select').value=state.gsDot.id
 return all
}
let expanded=false
$('#gear').onclick=()=>{$('footer').hidden=!$('footer').hidden}
$('#add').onclick=()=>{
 $('form').hidden=!$('form').hidden
 if(!$('form').hidden){
  $('footer').hidden=!!state.gsDot
  $('textarea').focus()
 }
}
$('#all').onclick=()=>{expanded=!expanded;render()}
function archive(){
 const history=state.gsHistory||[]
 return state.gsTask?[{name:state.gsTask,status:state.gsStatus==='done'?'done':'archived'},...history].slice(0,30):history
}
function close(){if(panel.hidden)return;panel.hidden=true;bubble.hidden=true;cycle()}
$('#close').onclick=close
$('#bot').onclick=()=>{poll();if(!panel.hidden)return close();panel.hidden=false;bubble.hidden=true;tabs();render();if(!working)pose('talk')}
$('#bot').onmouseenter=()=>{if(panel.hidden){poll();clearTimeout(alarm);pose(working?'busy':'wink');say()}}
document.addEventListener('keydown',e=>{if(e.key==='Escape')close()})
$('#bot').onmouseleave=()=>{speech++;bubble.hidden=true;if(panel.hidden){clearTimeout(alarm);alarm=setTimeout(cycle,1600)}}
act('#result',async()=>{
 const {url,id}=state.gsDot
 const result=state.gsStatus==='done'?resultKey():null
 const tabs=await chrome.tabs.query({url:'https://chatgpt.com/*'})
 const target=tabs.find(t=>t.id===id&&t.url===url)||tabs.find(t=>t.url===url)
 if(target){
  await chrome.windows.update(target.windowId,{focused:true})
  await chrome.tabs.update(target.id,{active:true})
 }else await chrome.tabs.create({url,active:true})
 if(result){
  await save({gsViewed:result})
  close()
 }
})
act('#reload',tabs)
act('#open',()=>chrome.tabs.create({url:'https://chatgpt.com/dots'}))
act('#bind',async()=>{
 const id=Number($('select').value)
 if(!id)throw Error('Выберите вкладку с открытым диалогом Dot.')
 await permission()
 const tab=await ready(id)
 if(!confirm('Привязать к Dot вкладку «'+tab.title+'»? Убедитесь, что это нужный диалог.'))return
 await save({gsHistory:archive(),gsDot:{id,url:tab.url},gsTurn:null,gsTaskStart:0,gsTask:'',gsStatus:'unknown'})
 await poll()
 msg('Диалог привязан.')
})
act('#send',async()=>{
 const input=$('textarea'),prompt=input.value.trim()
 if(!prompt||!state.gsDot)throw Error('Откройте и привяжите диалог Dot, затем введите задачу.')
 const {id,url}=state.gsDot
 $('#send').disabled=true
 try{
  const tab=await ready(id)
  if(tab.url!==url)throw Error('Вкладка изменилась. Привяжите диалог повторно.')
  await save({gsSending:Date.now()})
  const origin=await chrome.tabs.getCurrent()
  await chrome.tabs.update(id,{active:true})
  const result=await inside(id,compose,prompt,[],url)
  if(!result.sent)throw Error('Проверьте отправку во вкладке Dot.')
  input.value=''
  $('form').hidden=true
  await save({gsHistory:archive(),gsTaskStart:Date.now(),gsTask:prompt.replace(/\s+/g,' ').slice(0,110),gsTurn:null,gsStatus:'busy'})
  close()
  if(origin?.windowId===tab.windowId&&(await chrome.tabs.get(id)).active)await chrome.tabs.update(origin.id,{active:true})
 }finally{
  $('#send').disabled=false
  await save({gsSending:0})
  await poll()
 }
})
act('#idle',()=>save({gsTask:'',gsStatus:'',gsDot:null}))
act('#rest',()=>save({gsPark:!state.gsPark}))
act('#check',()=>refreshUsage($('#check'),$('#msg')))
async function poll(){
 if(state.gsDot)await chrome.runtime.sendMessage({type:'dot-change'}).catch(()=>{})
}
const keys=['gsViewed','gsHistory','gsTaskStart','gsDot','gsTask','gsStatus','gsPark','gsUsage']
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area!=='local')return
 for(const k of keys)if(changes[k])state[k]=changes[k].newValue
 render()
})
state=await chrome.storage.local.get(keys)
render();poll()
setInterval(()=>{if(!document.hidden)poll()},4000)
setInterval(()=>{if(!panel.hidden&&working)render()},30000)
document.addEventListener('visibilitychange',poll)
function pose(name){
 if(travel){
  const x=pet.getBoundingClientRect().left
  travel.cancel();travel=null;pet.style.left=x+'px'
 }
 pet.className=name
 $('.sign').textContent=({joy:'✦ ✓ ✦',think:'?',surprise:'!',worry:'⚠',tired:'▱',talk:'•••',love:'♥',coffee:'☕'})[name]||''
}
function cycle(){
 clearTimeout(alarm)
 if(!panel.hidden&&!working){pose('talk');return}
 if(document.hidden||pet.matches(':hover')){alarm=setTimeout(cycle,1500);return}
 const desk=27,bed=Math.max(0,innerWidth-130)
 const walk=()=>Math.round(innerWidth*(.22+Math.random()*.42))
 const tasks=state.gsStatus==='wait'?[[desk,'worry',5500],[desk,'think',4000]]:
  [[desk,'busy',11000],[desk,'think',3600],[walk(),'surprise',2400],[desk,'busy',9500],[desk,'tired',2800]]
 const idle=[[bed,'rest',13000],[bed,'coffee',4500],[walk(),'play',8000],[walk(),'love',3000],[desk,'think',4000],[desk,'tired',2800]]
 const plan=working?tasks:idle
 const notify=state.gsStatus==='done'&&!viewed()
 const finished=notify&&phase===0
 const [target,mood,duration]=finished?[desk,'joy',3400]:plan[(phase-(notify?1:0))%plan.length]
 phase++
 const still=working||state.gsPark||matchMedia('(prefers-reduced-motion: reduce)').matches
 const end=still?desk:Math.min(target,Math.max(0,innerWidth-95))
 pose('run')
 const start=pet.offsetLeft
 function arrive(){
  travel=null;pet.style.left=end+'px';pose(mood)
  alarm=setTimeout(cycle,duration)
 }
 if(still||Math.abs(end-start)<10){arrive();return}
 pet.classList.toggle('left',end<start)
 travel=pet.animate([{left:start+'px'},{left:end+'px'}],{duration:Math.min(4500,400+Math.abs(end-start)*2.5),easing:'ease-in-out'})
 travel.onfinish=arrive
}
window.addEventListener('resize',()=>{if(!bubble.hidden)positionBubble();else{pose('think');cycle()}})
document.addEventListener('visibilitychange',cycle)
