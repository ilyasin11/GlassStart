// Access only the selected chatgpt.com document after a user action.
export async function permission(){
 if(!await chrome.permissions.request({origins:['https://chatgpt.com/*']}))
  throw Error('Для этой операции нужен доступ к chatgpt.com.')
}
export async function inside(id,func,...args){
 const [{result}]=await chrome.scripting.executeScript({target:{tabId:id},func,args})
 if(result?.error)throw Error(result.error)
 return result
}
export const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
export async function ready(id){
 for(let n=0;n<80;n++){
  const tab=await chrome.tabs.get(id)
  if(tab.status==='complete'&&tab.url?.startsWith('https://chatgpt.com/'))return tab
  await sleep(250)
 }
 throw Error('Откройте ChatGPT и проверьте вход.')
}
export async function compose(prompt,files,dotURL){
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 const fail=error=>({error})
 const correct=()=>location.origin==='https://chatgpt.com'&&(dotURL?location.href===dotURL:location.pathname==='/')
 if(!correct())return fail('Адрес изменился. Проверьте вкладку.')
 let input
 for(let n=0;n<60;n++){
  input=document.querySelector('#prompt-textarea,[contenteditable=true][role=textbox],main textarea')
  if(input&&input.getClientRects().length)break
  await delay(200)
 }
 if(!input||!input.getClientRects().length)return fail('Поле ввода не найдено. Проверьте вход в ChatGPT.')
 const read=()=>String(input.value??input.innerText).trim()
 const scope=input.closest('form')||input.closest('[data-testid="composer"]')||input.parentElement.parentElement
 const attachments=()=>scope.querySelectorAll('[data-testid*="attachment"],[data-testid*="remove-file"],[aria-label*="Remove file"],[aria-label*="Удалить файл"]')
 if(read()||attachments().length)return fail('В чате есть черновик. Отправьте или очистите его вручную.')
 if(files.length){
  const transfer=new DataTransfer()
  for(const f of files){
   const bytes=Uint8Array.from(atob(f.data.split(',')[1]),c=>c.charCodeAt(0))
   transfer.items.add(new File([bytes],f.name,{type:f.type}))
  }
  const picker=[...document.querySelectorAll('input[type=file]')].find(x=>!x.accept||x.accept.includes('pdf')||x.accept.includes('*/*'))
  if(picker){
   picker.files=transfer.files
   picker.dispatchEvent(new Event('change',{bubbles:true}))
  }else input.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}))
  await delay(650)
 }
 if(!correct()||read())return fail('Проверьте черновик во вкладке.')
 input.focus()
 if(input.isContentEditable)document.execCommand('insertText',false,prompt)
 else{
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,prompt)
  input.dispatchEvent(new Event('input',{bubbles:true}))
 }
 const dots=dotURL&&location.pathname.startsWith('/dots/')
 const clean=s=>s.replace(/\s+/g,' ').trim()
 for(let n=0;n<120;n++){
  await delay(250)
  if(!correct()||!input.isConnected||clean(read())!==clean(prompt))break
  const send=dots?[...document.querySelectorAll('button')].find(b=>b.getClientRects().length&&/^(отправить( сообщение)?|send( message)?)$/i.test((b.getAttribute('aria-label')||b.innerText||b.title).trim())):scope.querySelector('[data-testid=send-button],#composer-submit-button,button[aria-label="Отправить"],button[aria-label="Send prompt"]')
  const visible=files.every(f=>scope.innerText.includes(f.name))||scope.querySelectorAll('[data-testid*=remove-file],[aria-label*="Remove file"],[aria-label*="Удалить файл"]').length>=files.length||scope.querySelectorAll('[data-testid*=attachment]').length>=files.length
  if(!visible||!dots&&scope.querySelector('[role=progressbar],[aria-busy=true],[role=alert]')||!send||send.disabled||send.getAttribute('aria-disabled')==='true'||/stop|останов/i.test(send.getAttribute('aria-label')||''))continue
  const count=()=>document.querySelectorAll('article,[role=article]').length
  const before=dots?count():0
  send.click()
  if(dots){
   for(let j=0;j<20;j++){
    await delay(150)
    if(!read()||count()>before||!input.isConnected)return {sent:true}
   }
   return {sent:false}
  }
  await delay(600)
  return {sent:!input.isConnected||!read()}
 }
 return {sent:false}
}
export function readUsage(){
 const root=document.querySelector('[role=dialog]')||(/settings|usage/i.test(location.pathname+location.hash)?document.querySelector('main'):null)
 if(!root)return []
 const lines=root.innerText.split('\n').map(s=>s.trim()).filter(Boolean)
 if(!lines.some(s=>/usage|использован|лимит|allowance/i.test(s)))return []
 return lines.flatMap((line,i)=>{
  if(!/\d\s*%/.test(line)||line.length>120||/скидк|discount|@/i.test(line))return []
  const before=lines.slice(Math.max(0,i-2),i).filter(v=>v.length<75&&!/[%@]/.test(v))
  const after=lines[i+1]||''
  if(!before.some(v=>/сброс|reset/i.test(v))&&/^(до сброса|resets? in)/i.test(after))before.push(after)
  return [[...before,line].join(' · ')]
 }).slice(0,5)
}
export function usageRows(text=''){
 return text.split('\n').flatMap(line=>{
  const parts=line.split(' · ')
  const i=parts.findIndex(v=>/\d\s*%/.test(v))
  if(i<0||/скидк|discount|кредит|credit/i.test(parts[i]))return []
  const context=parts.slice(0,i+1).join(' ')
  const reset=context.match(/(?:до сброса|сброс через|resets? in)[: ]+((?:\d+\s*(?:дн|д|ч|мин|days?|hours?|minutes?|[dhm])\.?\s*)+)/i)?.[1]?.trim()
  const weekly=/недел|week|\d+\s*(дн|days?|d)/i.test(context)
  const n=Number(parts[i].match(/(\d+(?:[.,]\d+)?)\s*%/)[1].replace(',','.'))
  if(n>100)return []
  const value=/использовано|used/i.test(parts[i])?+(100-n).toFixed(2):n
  return [{label:weekly?'Неделя':/сообщен|messages/i.test(context)?'Сообщения':/изображен|images/i.test(context)?'Изображения':/файлы|files/i.test(context)?'Файлы':'5 часов',value,reset}]
 })
}
// Serialized by chrome.scripting. Keep this function self-contained.
export function dotState(url,watch=false){
 if(location.href!==url)return null
 if(watch&&globalThis.orbitWatch?.url!==url){
  globalThis.orbitWatch?.observer.disconnect()
  let timer
  const observer=new MutationObserver(()=>{
   if(!chrome.runtime?.id){observer.disconnect();return}
   if(timer)return
   timer=setTimeout(()=>{
    timer=null
    chrome.runtime.sendMessage({type:'dot-change'}).catch(()=>observer.disconnect())
    if(location.href!==url)observer.disconnect()
   },700)
  })
  observer.observe(document.body,{childList:true,subtree:true,characterData:true})
  globalThis.orbitWatch={url,observer}
 }
 const dots=location.pathname.startsWith('/dots/')
 const main=dots?document.body:document.querySelector('main')||document.body
 if(dots){
  const messages=[...main.querySelectorAll('article,[role="article"]')].map(el=>{
   const heading=el.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"]')
   const author=(heading?.textContent||el.getAttribute('aria-label')||'').trim()
   const copy=el.cloneNode(true)
   copy.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"]')?.remove()
   copy.querySelectorAll('button,svg,time,[aria-hidden=true],[role=button],.sr-only').forEach(n=>n.remove())
   const body=copy.textContent.replace(/\s+/g,' ').trim()
   return {author,body,id:el.dataset.messageId||el.id}
  })
  const index=messages.findLastIndex(m=>/^(вы|you|me)[:：]?$/i.test(m.author))
  if(index>=0){
   const last=messages[index]
   const answers=messages.slice(index+1).filter(m=>m.body&&m.author)
   const signals=[...main.querySelectorAll('[role=status],[aria-live=polite],[data-testid*=typing]')].filter(n=>!n.querySelector('article')).map(n=>n.innerText).join(' ')
   const active=/печатает|работает|выполняет|думает|typing|working|thinking/i.test(signals)||main.querySelector('button[aria-label*="Остановить"],button[aria-label*="Stop generating"]')
   const interim=answers.length===1&&/^(проверю|поищу|соберу|изучу|подготовлю|начинаю|приступаю|сейчас проверю|i[’']ll )/i.test(answers[0].body)&&answers[0].body.length<500
   return {task:last.body.slice(0,110),key:last.body.slice(0,110),status:/ждёт ответа|needs your/i.test(signals)?'wait':active||interim||!answers.length?'busy':'done'}
  }
 }
 const turns=[...main.querySelectorAll('[data-message-author-role]')]
 const i=turns.findLastIndex(t=>t.dataset.messageAuthorRole==='user')
 const user=turns[i]
 const task=user?.innerText.replace(/\s+/g,' ').trim().slice(0,110)
 const reply=turns.slice(i+1).findLast(t=>t.dataset.messageAuthorRole==='assistant'&&t.innerText.trim())
 const status=[...main.querySelectorAll('[role=status],[data-testid=task-status]')].map(t=>t.innerText).join(' ')
 const stop=main.querySelector('[data-testid=stop-button],button[aria-label*="Stop generating" i],button[aria-label*="Остановить генерацию" i]')
 const busy=stop||/working|in progress|в работе|выполняет|выполняется|thinking|думает|работает/i.test(status)
 const wait=/needs your|waiting for you|ждёт ответа|нужен ответ|требуется подтверждение/i.test(status)
 if(!task&&!busy&&!wait)return null
 return {task,key:user?.dataset.messageId||String(i),status:wait?'wait':busy?'busy':reply?'done':'unknown'}
}
