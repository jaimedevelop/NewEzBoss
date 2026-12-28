const statusText = document.querySelector('p');
const button = document.querySelector('button');
async function setup() {
  const [source] = await chrome.tabs.query({active:true,currentWindow:true});
  const url = new URL(source.url);
  if (url.origin === 'https://alpha.ezboss.pro') {
    const opened = await chrome.tabs.sendMessage(source.id, {type:'open-hr'}).catch(() => false);
    statusText.textContent = opened ? 'Supplier panel opened.' : 'Open Alpha Products and refresh the page.';
    button.hidden = true;
    return;
  }
  if (!/(^|\.)(homedepot|lowes|ferguson|winsupplyinc)\.com$/.test(url.hostname)) {
    statusText.textContent = "Open a Home Depot, Lowe's, Ferguson or Winsupply product.";
    return;
  }
  statusText.textContent = 'Capture this product for review in Alpha Products.';
  button.disabled = false;
  button.onclick = async () => {
    button.disabled = true;
    try {
      const [frame] = await chrome.scripting.executeScript({target:{tabId:source.id},func:captureProduct});
      const fields = frame.result;
      if (!fields) throw new Error('Open a product page and wait for its details to load.');
      const token = crypto.randomUUID();
      const payload = {fields, token, manual:true};
      await chrome.storage.session.set({['pending-alpha-' + token]:payload});
      const tabs = await chrome.tabs.query({url:'https://alpha.ezboss.pro/products*'});
      const target = tabs.find(tab => tab.windowId === source.windowId) || tabs[0];
      const sent = target && await chrome.tabs.sendMessage(target.id,payload).catch(() => false);
      statusText.textContent = sent ? 'Sent for review.' : 'Queued. Open or refresh Alpha Products in this Chrome profile.';
      if (sent) {
        await chrome.tabs.update(target.id,{active:true});
        await chrome.windows.update(target.windowId,{focused:true});
      }
    } catch(error) {
      console.error('[EZBoss] Capture failed',error);
      statusText.textContent = error.message;
      button.disabled = false;
    }
  };
}
setup().catch(error => { statusText.textContent = error.message; });
