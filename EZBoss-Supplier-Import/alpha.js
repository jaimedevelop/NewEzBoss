const importVersion = chrome.runtime.getManifest().version;
const logPrefix = '[EZBoss ' + importVersion + ']';
console.info(logPrefix, 'Alpha supplier import active');
const host = document.createElement('div');
const shadow = host.attachShadow({ mode: 'closed' });
shadow.innerHTML = `
<style>
:host {position:fixed;bottom:50px;right:16px;z-index:2147483647;font:14px/1.4 system-ui;color:#172743}
section {background:white;padding:16px;border:1px solid #ccd5df;border-radius:12px;box-shadow:0 5px 28px #0003;width:min(325px,80vw);max-height:65vh;overflow:auto}
button {cursor:pointer;border:1px solid #cad5e2;border-radius:6px;background:white;color:#174ca5;padding:7px;margin:3px}
#toggle,#fill {background:#1758bf;color:white;padding:9px 14px}
#toggle {float:right}
input {padding:7px;width:60%}
label {display:block;padding:5px 0}
label input {width:auto}
p {overflow-wrap:anywhere;margin:8px 0}
</style>
<section hidden>
<strong>Supplier import v${importVersion}</strong>
<p role="status">Use Send to EZBoss on a supplier product page.</p>
<div id="actions" hidden>
<button id="create">Create New Product</button>
<button id="cancelImport" hidden>Cancel automatic fill</button>
<button id="retry">Retry SKU and Price</button>
<button id="append">Add Supplier to Existing Product</button>
</div>
<div id="products"></div>
<div id="preview"></div>

</section>
<button id="toggle">Supplier Import</button>`;
const get = selector => shadow.querySelector(selector);
const panel = get('section');
const statusLine = get('p');
const products = new Map();
let fields = {};

const onProducts = () => /^\/products\/?$/.test(location.pathname);

async function sendToWorker(message) {
  try {
    if (!chrome.runtime?.id) throw new Error('Extension reloaded');
    await chrome.runtime.sendMessage(message);
  } catch (error) {
    statusLine.textContent = 'Refresh Alpha Products to reconnect the updated extension.';
    panel.hidden = false;
    console.info('[EZBoss] Reconnect required', error.message);
  }
}

function openPanel() {
  panel.hidden = false;
  sendToWorker({ type: 'ezboss-hd-ready' });
}
get('#toggle').onclick = () => {
  if (panel.hidden) openPanel();
  else panel.hidden = true;
};
function syncPage() {
  if (onProducts() && !host.isConnected) {
    document.body.append(host);
    sendToWorker({ type: 'ezboss-hd-ready' });
  } else if (!onProducts()) host.remove();
}
function addButton(parent, text, action) {
  const button = document.createElement('button');
  button.textContent = text;
  button.onclick = action;
  parent.append(button);
}
function preview(product) {
  if (waiting) stopWaiting();
  fields = product;
  if (fields['Product Image URL']?.startsWith('//')) fields['Product Image URL'] = 'https:' + fields['Product Image URL'];
  const preview = get('#preview');
  preview.replaceChildren();
  for (const [name, value] of Object.entries(fields)) {
    if (!value) continue;
    const line = document.createElement('p');
    line.textContent = name + ': ' + value;
    addButton(line, 'Copy', async () => {
      try {
        await navigator.clipboard.writeText(value);
        statusLine.textContent = name + ' copied.';
      } catch { statusLine.textContent = 'Select the value and copy it manually.'; }
    });
    preview.append(line);
  }
  get('#actions').hidden = false;
  statusLine.textContent = 'Check the product, selling unit and price before filling Alpha.';
  panel.scrollTop = 0;
}

function receiveProduct(data) {
  const product = data.fields;
  if (!product?.['Product Name']) throw new Error('Please send this product again with Supplier Import.');
  products.set(product['Product URL'], product);
  const list = get('#products');
  list.replaceChildren();
  if (products.size > 1) {
    for (const row of products.values()) addButton(list, row.Supplier + ' - ' + row['Product Name'], () => preview(row));
  }
  preview(product);
}

chrome.runtime.onMessage.addListener((data, sender, respond) => {
  if (!onProducts()) return;
  if (data.type === 'check-hr') return respond(true);
  if (data.type === 'open-hr') {
    openPanel();
    respond(true);
    return;
  }
  panel.hidden = false;
  try {
    receiveProduct(data);
    if (data.token) sendToWorker({ type: 'ezboss-hd-received', token: data.token });
    respond(true);
  } catch (error) {
    statusLine.textContent = error.message;
    respond(false);
  }
});
syncPage();
setInterval(syncPage, 1000);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const normalize = text => String(text || '').toLowerCase().replace(/^the /, '').replace(/[^a-z0-9]/g, '');
const visible = (root, selector) => [...root.querySelectorAll(selector)].filter(el => el.getClientRects().length);
const named = (root, selector, name) => visible(root, selector).filter(el => normalize(el.innerText) === normalize(name));
function setValue(input, value) {
  if (!input || input.disabled || input.readOnly || !value) return false;
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set;
  if (!setter) return false;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles:true }));
  input.dispatchEvent(new Event('change', { bubbles:true }));
  return true;
}
async function choose(label, value) {
  const control = label.control || label.parentElement.querySelector('select,[role=combobox],button,input');
  if (!control || !value) return false;
  const equal = text => normalize(text) === normalize(value);
  if (control.tagName === 'SELECT') {
    const options = [...control.options].filter(option => equal(option.text));
    return options.length === 1 && setValue(control, options[0].value);
  }
  if (equal(control.value || control.innerText)) return true;
  control.click();
  await wait(180);
  const options = visible(document, '[role=option], [role=listbox] li, [class*="cursor-pointer"]').filter(el => equal(el.innerText));
  if (options.length === 1) options[0].click();
  else control.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape',bubbles:true}));
  await wait(150);
  return equal(control.value || control.innerText) || equal(label.parentElement.querySelector('button,input')?.innerText);
}
function productDialog(edit) {
  const heading = visible(document,'h1,h2,h3,h4,[role=heading]').find(el =>
    (edit ? /^Edit Product$/i : /^(Add|New|Create)( New)? Product$/i).test(el.innerText.trim()));
  let root = heading?.parentElement;
  while (root && root !== document.body) {
    const hasTabs = named(root, 'button,[role=tab]', 'General').length && named(root, 'button,[role=tab]', 'SKU').length;
    if (hasTabs) return root;
    root = root.parentElement;
  }
}
async function waitForControl(find, attempts = 20) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const result = find();
    if (result) return result;
    await wait(100);
  }
}

function supplierRows(root, name) {
  const labels = visible(root, 'label,span,div,p').filter(el =>
    !el.children.length && ['store', 'storesupplier', 'supplier'].includes(normalize(el.innerText)));
  const rows = [];
  for (const label of labels) {
    let row = label.parentElement;
    while (row && row !== root) {
      const inputLabel = named(row, 'label,span,div,p', name === 'Price' ? 'Price' : 'SKU/Part Number')
        .find(el => !el.children.length);
      if (inputLabel) {
        const input = inputLabel.control || inputLabel.parentElement.querySelector('input:not([type=hidden])');
        const wrapper = label.parentElement;
        const control = label.control || wrapper.querySelector('select,[role=combobox],button,input:not([type=hidden]),[aria-haspopup],[class*="cursor-pointer"]') ||
          label.nextElementSibling?.firstElementChild || label.nextElementSibling;
        if (input && control && !rows.some(item => item.input === input)) {
          const selected = control.selectedOptions?.[0]?.text || control.value || control.innerText || '';
          rows.push({ input, control, selected: selected.trim() });
        }
        break;
      }
      row = row.parentElement;
    }
  }
  return rows;
}

function addRowButton(root, name) {
  return visible(root, 'button,[role=button]').find(button =>
    [button.innerText, button.getAttribute('aria-label'), button.title].some(text =>
      ['add' + name.toLowerCase(), 'addnew' + name.toLowerCase()].includes(normalize(text))));
}

async function fillSupplierRow(edit, name, supplier, value) {
  const root = await waitForControl(() => {
    const dialog = productDialog(edit);
    if (dialog && (addRowButton(dialog, name) || supplierRows(dialog, name).length)) return dialog;
  });
  if (!root) throw new Error('open the ' + name + ' tab and retry when its controls appear');
  const rows = () => supplierRows(productDialog(edit) || root, name);
  const matches = text => normalize(text) === normalize(supplier);
  const empty = row => !row.input.value.trim() || (name === 'Price' && Number(row.input.value) === 0);
  value = String(value).trim();
  let index = rows().findIndex(row => matches(row.selected));
  if (index < 0) {
    index = rows().findIndex(row => /^(select|choose|search|$)/i.test(row.selected) && empty(row));
    if (index < 0) {
      const add = addRowButton(productDialog(edit) || root, name);
      if (!add) throw new Error('could not find Add ' + name);
      index = rows().length;
      add.click();
    }
    const row = await waitForControl(() => rows()[index]);
    if (!row) throw new Error('could not locate the supplier row');
    const control = row.control;
    if (control.tagName === 'SELECT') {
      const option = await waitForControl(() => [...control.options].find(item => matches(item.text)));
      if (option) setValue(control, option.value);
    } else {
      control.click();
      await wait(150);
      const option = await waitForControl(() => {
        const choices = visible(document, '[role=option],li,button,div,span').filter(el =>
          matches(el.innerText) && !control.contains(el) && !el.contains(control) &&
          (el.closest('[role=listbox],[role=option],li,button,[class*="cursor-pointer"]') ||
            el.closest('[class*="absolute"],[class*="popover"]')));
        return choices.find(el => !el.children.length) || choices[0];
      });
      if (option) option.click();
      else control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
  }
  const selected = await waitForControl(() => {
    return rows().find(row => matches(row.selected));
  });
  if (!selected) throw new Error('select ' + supplier + ' in the row, then retry');
  const correct = row => {
    const actual = row.input.value.trim();
    return matches(row.selected) && actual && (name === 'Price' ? Number(actual) === Number(value) : actual === value);
  };
  if (correct(selected)) return;
  if (!empty(selected)) throw new Error('existing value kept');
  for (let attempt = 0; attempt < 2; attempt++) {
    const current = rows().find(row => matches(row.selected));
    if (!current || !empty(current)) break;
    current.input.focus();
    if (!setValue(current.input, value)) throw new Error('field is unavailable');
    await wait(150);
    if (current.input.isConnected) current.input.blur();
    await wait(250);
    if (await waitForControl(() => rows().some(correct))) return;
  }
  const actual = rows().find(row => matches(row.selected));
  if (!actual) throw new Error('supplier selection was lost. Choose ' + supplier + ' and retry');
  throw new Error(actual.input.value ? 'Alpha changed the entered value. Review it before saving' : 'Alpha cleared the field. Use Copy to enter it');

}

async function fillProduct(edit, supplierOnly) {
  const product = fields;
  let root = productDialog(edit);
  if (!root) throw new Error(edit ? 'Open Edit Product for the matching item first.' : 'Open Add Product first.');
  const missing = [];
  async function tab(name) {
    root = await waitForControl(() => productDialog(edit));
    const button = root && named(root,'button,[role=tab]',name)[0];
    if (!button || !root.isConnected) throw new Error('Open the product form and check the ' + name + ' tab.');
    const label = { General: 'Product Name', Stock: 'Unit', Image: 'Product Image URL' }[name];
    statusLine.textContent = 'Opening ' + name + '...';
    button.click();
    root = await waitForControl(() => {
      const current = productDialog(edit);
      if (!current) return;
      const ready = label ? named(current, 'label', label).length :
        addRowButton(current, name) || supplierRows(current, name).length;
      if (ready) return current;
    }, 60);
    if (!root) {
      const current = productDialog(edit);
      const controls = current ? visible(current, 'button,label,[role=tab]').map(el =>
        el.getAttribute('aria-label') || el.innerText.trim()).filter(Boolean).slice(0, 25) : [];
      console.error(logPrefix, name, 'Tab controls unavailable', controls);
      throw new Error(name + ' controls did not appear within 6 seconds. Check the Alpha console.');
    }
    console.info(logPrefix, name, 'Tab ready');
  }
  function fill(label, key) {
    const input = label.control || label.parentElement.querySelector('input,textarea');
    if (!input || input.value.trim() || input.getAttribute('role') === 'combobox') return;
    if (!setValue(input, product[key])) missing.push(key);
  }
  if (!edit && !supplierOnly) {
    await tab('General');
    for (const key of ['Product Name','Brand','Trade','Section','Category','Subcategory','Type','Size (Optional)','Description']) {
      const label = named(root,'label',key)[0];
      if (!label || !product[key]) { missing.push(key); continue; }
      if (['Product Name','Description'].includes(key)) fill(label,key);
      else if (!await choose(label,product[key])) missing.push(key);
    }
    await tab('Stock');
    const unit = named(root,'label','Unit')[0];
    if (unit && product.Unit) fill(unit,'Unit');
    await tab('Image');
    const image = named(root,'label','Product Image URL')[0];
    if (image) fill(image,'Product Image URL');
  }
  const supplierReport = [];
  for (const name of ['SKU', 'Price']) {
    const value = name === 'SKU' ? product['SKU/Part Number'] || product['Item Number'] : product.Price;
    try {
      if (!value) throw new Error('missing from supplier page');
      await tab(name);
      await fillSupplierRow(edit, name, product.Supplier, value);
      supplierReport.push(name + ' filled');
    } catch (error) {
      supplierReport.push(name + ' - ' + error.message);
      console.warn(logPrefix, name, error.message, 'Supplier rows:', root ? supplierRows(root, name).length : 0);
    }
  }
  if (!supplierReport.some(result => result.includes(' - '))) await tab(edit ? 'SKU' : 'General');
  statusLine.textContent = supplierReport.join('. ') + '. Review units and all tabs before saving.' + (missing.length ? ' Check ' + missing.join(', ') + '.' : '');
}

let waiting = false;
let filling = false;
let choiceButton;
const createButton = get('#create');

function manualChoice() {
  return visible(document, 'button,[role=button]').find(button =>
    /^(?:enter |add |create |input |type |fill (?:in )?)?manual(?:ly| entry)?(?:\s|$)/i.test(button.innerText.trim()));
}

function stopWaiting() {
  waiting = false;
  choiceButton?.remove();
  choiceButton = undefined;
  get('#cancelImport').hidden = true;
  createButton.textContent = 'Create New Product';
}

async function applyFields(edit, supplierOnly = false) {
  if (filling) return;
  stopWaiting();
  filling = true;
  const buttons = shadow.querySelectorAll('#actions button');
  buttons.forEach(button => button.disabled = true);
  statusLine.textContent = 'Filling Alpha fields...';
  try { await fillProduct(edit, supplierOnly); }
  catch (error) { console.error(logPrefix, 'Fill failed', error); statusLine.textContent = error.message; }
  finally {
    filling = false;
    buttons.forEach(button => button.disabled = false);
  }
}

function checkStep() {
  if (filling || !fields['Product Name']) return;
  if (!onProducts() || productDialog(true)) {
    if (waiting) stopWaiting();
    return;
  }
  if (productDialog(false)) {
    if (waiting) void applyFields(false);
    else createButton.textContent = 'Use supplier import data';
    return;
  }
  if (!waiting) createButton.textContent = 'Create New Product';
  const manual = manualChoice();
  if (!manual || choiceButton?.isConnected) return;
  choiceButton = document.createElement('button');
  choiceButton.type = 'button';
  choiceButton.textContent = 'Use supplier import data';
  choiceButton.style.cssText = 'padding:10px 14px;background:#1758bf;color:white;border-radius:6px;margin:8px;cursor:pointer';
  choiceButton.onclick = event => {
    event.stopPropagation();
    startWaiting();
    manual.click();
  };
  manual.after(choiceButton);
}

function startWaiting() {
  waiting = true;
  get('#cancelImport').hidden = false;
  createButton.textContent = 'Use supplier import data';
  statusLine.textContent = 'Choose Manual in Alpha. The form will fill when it opens.';
}

createButton.onclick = () => {
  if (productDialog(false)) return applyFields(false);
  if (productDialog(true)) {
    statusLine.textContent = 'Close Edit Product before creating a new product.';
    return;
  }
  const manual = manualChoice();
  const add = named(document,'button','Add Product');
  const wasWaiting = waiting;
  startWaiting();
  if (manual) manual.click();
  else if (!wasWaiting && add.length === 1) add[0].click();
};
get('#retry').onclick = () => applyFields(Boolean(productDialog(true)), true);
get('#append').onclick = () => applyFields(true);
get('#cancelImport').onclick = () => {
  stopWaiting();
  statusLine.textContent = 'Automatic fill canceled.';
};
document.addEventListener('click', event => {
  if (!waiting) return;
  const button = event.target.closest?.('button,[role=button]');
  if (button && /^(close|cancel)$/i.test(button.getAttribute('aria-label') || button.innerText.trim())) stopWaiting();
}, true);
document.addEventListener('keydown', event => {
  if (waiting && event.key === 'Escape') stopWaiting();
});
setInterval(checkStep, 400);
