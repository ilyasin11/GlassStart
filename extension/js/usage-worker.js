import {inside,readUsage,usageRows} from './chat-bridge.js'

const name='orbit-usage'
const url='https://chatgpt.com/settings/usage?tab=overview'
const options={origins:['https://chatgpt.com/*']}
let pending
async function schedule(){
 const {usageMinutes=240}=await chrome.storage.local.get('usageMinutes')
 if(![0,30,60,120,240,360,720,1440].includes(usageMinutes)){
  await chrome.storage.local.set({usageMinutes:240,usageLastInterval:240})
  return schedule()
 }
 const alarm=await chrome.alarms.get(name)
 if(!usageMinutes)return chrome.alarms.clear(name)
 if(alarm?.periodInMinutes!==usageMinutes)
  await chrome.alarms.create(name,{periodInMinutes:usageMinutes})
}
async function readFresh(){
 if(!await chrome.permissions.contains(options))throw Error('Нажмите «Обновить» и разрешите доступ к ChatGPT.')
 const tab=await chrome.tabs.create({url,active:false})
 try{
  for(let i=0;i<36;i++){
   await new Promise(resolve=>setTimeout(resolve,500))
   const current=await chrome.tabs.get(tab.id)
   if(current.status!=='complete'||!current.url?.startsWith('https://chatgpt.com/settings/usage'))continue
   const lines=await inside(tab.id,readUsage).catch(()=>[])
   const rows=usageRows(lines.join('\n'))
   if(rows.length&& (rows.length>=2||i>=12)){
    await chrome.storage.local.set({gsUsage:{text:lines.join('\n'),time:Date.now()},usageError:''})
    return {ok:true}
   }
  }
  throw Error('Нет данных. Проверьте вход в ChatGPT и повторите обновление.')
 }finally{
  const current=await chrome.tabs.get(tab.id).catch(()=>null)
  if(current&&!current.active&&current.url?.startsWith('https://chatgpt.com/settings/usage'))
   await chrome.tabs.remove(tab.id).catch(()=>{})
 }
}
function refresh(){
 if(!pending)pending=readFresh().catch(async e=>{
  await chrome.storage.local.set({usageError:e.message})
  return {error:e.message}
 }).finally(()=>{pending=null})
 return pending
}
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===name)refresh()})
chrome.runtime.onStartup.addListener(schedule)
chrome.runtime.onInstalled.addListener(schedule)
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message?.type==='usage-refresh'){
  refresh().then(reply)
  return true
 }
 if(message?.type==='usage-schedule'){
  schedule().then(()=>chrome.alarms.get(name)).then(a=>reply({next:a?.scheduledTime}))
  return true
 }
})
