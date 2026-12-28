chrome.runtime.onMessage.addListener((message, sender, respond) => {
  console.info('[EZBoss HR] Worker received', message.type);
  // sender.url can retain the initial URL after React Router navigation.
  const localApp = sender.url?.startsWith('https://alpha.ezboss.pro/') || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(sender.url);
  const alpha = sender.url?.startsWith('https://alpha.ezboss.pro/');
  if ((localApp || alpha) && ['ezboss-hd-ready', 'ezboss-hd-received'].includes(message.type)) {
    chrome.storage.session.get(null).then(async entries => {
      for (const [key, payload] of Object.entries(entries)) {
        if (!key.startsWith('pending-hr-') && !(alpha && key.startsWith('pending-alpha-'))) continue;
        if (message.type === 'ezboss-hd-ready') {
          await chrome.tabs.sendMessage(sender.tab.id, payload);
        } else if (message.token === payload.token) {
          await chrome.storage.session.remove(key);
        }
      }
    }).catch(error => console.error('[EZBoss HR] Delivery failed', error));
    return;
  }
  respond(false);
});
