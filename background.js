chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message === 'goto-default-newtab' || message === 'reload-this-tab') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      try {
        if (tabs[0]?.id) {
          if (message === 'goto-default-newtab') {
            chrome.tabs.update(tabs[0].id, { url: 'chrome://newtab/' });
          } else {
            chrome.tabs.reload(tabs[0].id);
          }
        }
      } catch (e) {
        // Ignore tab operation errors
      }
    });
    // Fire-and-forget from newtab, no response needed
    return false;
  }
});