console.info('[EZBoss HR] App connection active', chrome.runtime.getManifest().version);
window.addEventListener('message', event => {
  if (!/^\/products\/list\/?$/.test(location.pathname)) return;
  if (event.source !== window || event.origin !== location.origin) return;
  if (event.data?.type?.startsWith?.('ezboss-hd-')) console.info('[EZBoss HR] App event', event.data.type);
  if (event.data?.type === 'ezboss-hd-ready' || event.data?.type === 'ezboss-hd-received') {
    if (document.getElementById('hd-query')) {
      chrome.runtime.sendMessage({ type: event.data.type, token: event.data.token }).catch(error => console.error('[EZBoss HR] Extension message failed', error));
    }
    return;
  }
  if (event.data?.type === 'ezboss-hd-details') {
    chrome.runtime.sendMessage({ type: 'details', urls: event.data.urls }).catch(error => console.error('[EZBoss HR] Extension message failed', error));
    return;
  }
  if (event.data?.type !== 'ezboss-hd-search') return;
  const { id, query } = event.data;
  if (typeof query !== 'string' || !query.trim() || query.length > 200) return;
  chrome.runtime.sendMessage({ type: 'search', query, id }).then(opened => {
    window.postMessage({ type: 'ezboss-hd-opened', id, opened }, location.origin);
  }).catch(error => console.error('[EZBoss HR] Extension message failed', error));
});
chrome.runtime.onMessage.addListener((data, sender, respond) => {
  if (data.type === 'check-hr') {
    respond(Boolean(document.getElementById('hd-query')));
    return;
  }
  if (data.manual && !document.getElementById('hd-query')) {
    respond(false);
    return;
  }
  respond(true);
  window.postMessage({ type: data.results ? 'ezboss-hd-results' : 'ezboss-hd-product', ...data }, location.origin);
});
