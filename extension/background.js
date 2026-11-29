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
    title: enabled ? 'Glass Start: включён (клик — выключить)' : 'Glass Start: выключен (клик — включить)',
  });
}

async function setMode(enabled, tab) {
  await chrome.storage.local.set({ redirectNewTab: enabled });
  if (!tab || tab.id == null || tab.incognito) return; // в инкогнито вкладку не трогаем
  const url = tab.url || tab.pendingUrl || '';
  try {
    if (!enabled && isExt(url)) await chrome.tabs.update(tab.id, { url: NATIVE_NTP_URL });
    if (enabled && isNative(url)) await chrome.tabs.update(tab.id, { url: EXT_NEWTAB_URL });
  } catch (e) { console.error('[Glass Start][bg] setMode failed', e); }
}

chrome.tabs.onCreated.addListener(async (tab) => {
  try {
    if (tab.incognito) return; // в инкогнито страницу расширения открыть нельзя
    if (!(await isEnabled())) return;
    const url = tab.pendingUrl || tab.url || '';
    if (isNative(url)) await chrome.tabs.update(tab.id, { url: EXT_NEWTAB_URL });
  } catch (e) { console.warn('[Glass Start][bg] redirect failed', e); }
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