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
 const clean=s=>s.replace(/\s+/g,' ').trim()
 for(let n=0;n<120;n++){
  await delay(250)
  if(!correct()||!input.isConnected||clean(read())!==clean(prompt))break
  const send=scope.querySelector('[data-testid=send-button],#composer-submit-button,button[aria-label="Отправить"],button[aria-label="Send prompt"]')
  const visible=files.every(f=>scope.innerText.includes(f.name))||scope.querySelectorAll('[data-testid*=remove-file],[aria-label*="Remove file"],[aria-label*="Удалить файл"]').length>=files.length||scope.querySelectorAll('[data-testid*=attachment]').length>=files.length
  if(!visible||scope.querySelector('[role=progressbar],[aria-busy=true],[role=alert]')||!send||send.disabled||send.getAttribute('aria-disabled')==='true'||/stop|останов/i.test(send.getAttribute('aria-label')||''))continue
  send.click()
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
 return lines.flatMap((s,i)=>{
  if(!/\d{1,3}\s*%/.test(s))return []
  const parts=lines.slice(Math.max(0,i-1),i+3).filter(v=>v.length<=120&&!v.includes('@'))
  return [parts.join(' · ')]
 }).slice(0,5)
}
export function dotState(url,task){
 if(location.href!==url)return 'unknown'
 const main=document.querySelector('main')||document.body
 if(main.querySelector('[data-testid=stop-button],button[aria-label="Stop generating"],button[aria-label="Остановить генерацию"]'))return 'busy'
 const status=main.querySelector('[role=status]')?.innerText||''
 if(/working|в работе|выполняет|thinking/i.test(status))return 'busy'
 if(/needs your|ждёт ответа|нужен ответ/i.test(status))return 'wait'
 const turns=main.querySelectorAll('[data-message-author-role]')
 const lastUser=Array.from(turns).reverse().find(x=>x.getAttribute('data-message-author-role')==='user')
 if(task&&lastUser?.innerText.includes(task)&&turns[turns.length-1].getAttribute('data-message-author-role')==='assistant')return 'reply'
 return 'unknown'
}
