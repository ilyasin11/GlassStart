import './js/usage-worker.js'
const EXT_NEWTAB_URL = chrome.runtime.getURL('newtab.html');
const NATIVE_NTP_URL = 'chrome://newtab/';
const isNative = (u = '') => /^(chrome|brave):\/\/newtab\/?/.test(u);
const isExt = (u = '') => u.startsWith(EXT_NEWTAB_URL);

async function isEnabled() {
  const { redirectNewTab = true } = await chrome.storage.local.get('redirectNewTab');
  return redirectNewTab;
}

async function updateBadge() {
  const enabled = await isEnabled();
  await chrome.action.setBadgeText({ text: enabled ? '' : 'OFF' });
  await chrome.action.setBadgeBackgroundColor({ color: '#6b7280' });
  await chrome.action.setTitle({
    title: enabled ? 'O R B I T: включён (клик — выключить)' : 'O R B I T: выключен (клик — включить)',
  });
}

async function setMode(enabled, tab) {
  await chrome.storage.local.set({ redirectNewTab: enabled });
  if (!tab || tab.id == null || tab.incognito) return; // в инкогнито вкладку не трогаем
  const url = tab.url || tab.pendingUrl || '';
  try {
    if (!enabled && isExt(url)) await chrome.tabs.update(tab.id, { url: NATIVE_NTP_URL });
    if (enabled && isNative(url)) await chrome.tabs.update(tab.id, { url: EXT_NEWTAB_URL });
  } catch (e) { console.error('[O R B I T][bg] setMode failed', e); }
}

chrome.tabs.onCreated.addListener(async (tab) => {
  try {
    if (tab.incognito) return; // в инкогнито страницу расширения открыть нельзя
    if (!(await isEnabled())) return;
    const url = tab.pendingUrl || tab.url || '';
    if (isNative(url)) await chrome.tabs.update(tab.id, { url: EXT_NEWTAB_URL });
  } catch (e) { console.warn('[O R B I T][bg] redirect failed', e); }
});

chrome.action.onClicked.addListener(async (tab) => {
  await setMode(!(await isEnabled()), tab);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = typeof message === 'string' ? message : message?.type;
  if (type === 'disable-and-go-native') {
    setMode(false, sender.tab).then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.redirectNewTab) updateBadge();
});
chrome.runtime.onInstalled.addListener(updateBadge);
chrome.runtime.onStartup.addListener(updateBadge);
updateBadge();
import {inside,dotState} from './js/chat-bridge.js'

let checking
function syncDot(){
 if(!checking)checking=inspectDot().catch(console.warn).finally(()=>{checking=null})
 return checking
}
async function inspectDot(){
 const store=chrome.storage.local
 const state=await store.get(['gsDot','gsTask','gsStatus','gsTaskStart','gsHistory','gsTurn','gsSending'])
 const binding=state.gsDot
 if(!binding||!binding.url?.startsWith('https://chatgpt.com/')||Date.now()-state.gsSending<45000)return
 const tabs=await chrome.tabs.query({url:'https://chatgpt.com/*'})
 const tab=tabs.find(t=>t.id===binding.id&&t.url===binding.url)
  ||tabs.find(t=>t.url===binding.url)
  ||tabs.find(t=>t.id===binding.id&&state.gsTask)
 const patch={}
 let snapshot
 if(tab){
  try{snapshot=await inside(tab.id,dotState,tab.url,true)}catch{}
 }
 const matches=snapshot?.task&&snapshot.task===state.gsTask?.replace(/\s+/g,' ').trim()
 const moved=tab?.url!==binding.url
 if(!tab||!snapshot||(moved&&!matches)){
  if(state.gsStatus==='busy'&&(!tab||!state.gsTaskStart||Date.now()-state.gsTaskStart>30000))patch.gsStatus='unknown'
 }else{
  // Do not mistake the preceding reply for the newly submitted task.
  if(state.gsTask&&!matches&&(!snapshot.task||(!state.gsTurn&&state.gsTaskStart&&state.gsStatus!=='done'))){
   if(snapshot.status!=='busy'||snapshot.task){
    if(state.gsStatus==='busy'&&Date.now()-state.gsTaskStart>30000)patch.gsStatus='unknown'
    else return
   }
  }
  if(!patch.gsStatus){
  if(moved||tab.id!==binding.id)patch.gsDot={id:tab.id,url:tab.url}
  if(snapshot.task&&(!matches||(state.gsTurn&&state.gsTurn!==snapshot.key&&!moved&&!tab.url.includes('/dots/')))){
   if(state.gsTask)patch.gsHistory=[{name:state.gsTask,status:state.gsStatus==='done'?'done':'archived'},...(state.gsHistory||[])].slice(0,30)
   patch.gsTask=snapshot.task
   patch.gsTaskStart=Date.now()
  }
  if(snapshot.task&&snapshot.key!==state.gsTurn)patch.gsTurn=snapshot.key
  if(snapshot.status!==state.gsStatus){
   if(snapshot.status!=='unknown'||state.gsStatus!=='busy'||Date.now()-state.gsTaskStart>30000)
    patch.gsStatus=snapshot.status
  }
  }
 }
 if(!Object.keys(patch).length)return
 const current=await store.get(['gsDot','gsTaskStart','gsSending'])
 if(current.gsDot?.id===binding.id&&current.gsDot.url===binding.url&&current.gsTaskStart===state.gsTaskStart&&current.gsSending===state.gsSending)
  await store.set(patch)
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
 if(message?.type!=='dot-change')return
 syncDot().then(()=>respond(true))
 return true
})
chrome.tabs.onUpdated.addListener(async(id,change)=>{
 if(!change.url&&change.status!=='complete')return
 const {gsDot}=await chrome.storage.local.get('gsDot')
 if(gsDot&&(gsDot.id===id||gsDot.url===change.url))syncDot()
})
chrome.tabs.onRemoved.addListener(async id=>{
 const {gsDot}=await chrome.storage.local.get('gsDot')
 if(gsDot?.id===id)syncDot()
})
