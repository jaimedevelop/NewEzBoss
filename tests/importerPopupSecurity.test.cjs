const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('extension popup renders scraped markup as text and rejects credential-bearing image URLs', () => {
  const elements = new Map(); const created = [];
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.classList = { add() {}, remove() {} }; this.style = {}; this.dataset = {}; }
    addEventListener() {}
    append(...nodes) { this.children.push(...nodes); }
    appendChild(node) { this.children.push(node); }
    set innerHTML(value) { assert.equal(value, '', 'untrusted popup rendering must use DOM nodes'); this.children = []; }
  }
  const document = {
    querySelectorAll() { return []; },
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element('div')); return elements.get(id); },
    createElement(tag) { created.push(tag); return new Element(tag); },
  };
  const supplier = { supplier: '<script>bad()</script>', sku: '<img onerror=bad()>', price: '12.00', imageUrl: 'https://key:secret@example.test/image' };
  const context = vm.createContext({ document, URL, console, setTimeout() {}, chrome: { storage: { local: { get(_keys, cb) { cb({ collectedSuppliers: [supplier] }); } } } } });
  vm.runInContext(fs.readFileSync('EzBossImporter_chrome_extension/popup.js', 'utf8'), context);
  assert.equal(created.includes('script'), false);
  assert.equal(created.includes('img'), false);
  assert.equal(elements.get('suppliersList').children.length, 1);
  const badge = elements.get('suppliersList').children[0].children[0].children[0];
  assert.equal(badge.textContent, supplier.supplier);
});

test('store product handoff validates the source and returns to the requesting tab without navigation', async () => {
  const ts = require('typescript');
  const request = { id: 'request-id', store: 'lowes', expiresAt: Date.now() + 60_000 };
  const storeTab = { id: 1, active: true, url: 'https://www.lowes.com/pd/Example/123456?tracking=1' };
  const appTab = { id: 2, url: 'https://alpha.ezboss.pro/products' };
  const manifest = JSON.parse(fs.readFileSync('EzBossImporter_chrome_extension/manifest.json'));
  assert.ok(manifest.host_permissions.includes('https://alpha.ezboss.pro/*'));
  const listeners = new Map();
  const keys = new Map([['ezboss_store_import_request', JSON.stringify(request)]]);
  const update = [];
  const context = vm.createContext({
    URL, console, Date, setTimeout() {},
    document: { querySelectorAll: () => [], getElementById: id => ({ addEventListener: (_event, listener) => listeners.set(id, listener), classList: { add() {}, remove() {} } }) },
    location: new URL(appTab.url),
    sessionStorage: { getItem: key => keys.get(key) ?? null, setItem: (key, value) => keys.set(key, value) },
    window: { close() {} },
    alert: message => assert.fail(message),
    chrome: {
      storage: { local: { get: (requested, callback) => callback(requested.includes('includeImages') && requested.includes('collectedSuppliers')
        ? { collectedSuppliers: [{ supplier: 'Lowe’s', url: storeTab.url, sku: '123456', price: '12.00' }], ezbossUrl: 'https://untrusted.example' }
        : {}) } },
      tabs: {
        query: async options => options.active ? [storeTab] : [appTab, storeTab],
        sendMessage: async () => ({ url: storeTab.url, name: 'Example', sku: '123456', price: '' }),
        update: async (tabId, options) => update.push({ tabId, ...options }),
      },
      scripting: { executeScript: async ({ func, args }) => [{ result: vm.runInContext(`(${func})(...${JSON.stringify(args)})`, context) }] },
    },
  });
  vm.runInContext(fs.readFileSync('EzBossImporter_chrome_extension/popup.js', 'utf8'), context);
  await vm.runInContext('sendStoreProduct()', context);
  assert.equal(JSON.stringify(update), JSON.stringify([{ tabId: 2, active: true }]));

  keys.delete('ezboss_store_import_result');
  update.length = 0;
  // The scan action can run while the EzBoss tab is active and must preserve the open modal.
  storeTab.active = false;
  await listeners.get('sendToEzboss')();
  assert.deepEqual(update, [{ tabId: 2, active: true }]);

  const { outputText } = ts.transpileModule(fs.readFileSync('src/services/inventory/store/storeImporter.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL });
  const raw = keys.get('ezboss_store_import_result');
  const item = exports.parseStoreImport(raw, request.id, 'lowes');
  assert.equal(item.sourceUrl, 'https://www.lowes.com/pd/Example/123456');
  assert.equal(item.price, null);
  assert.equal(item.storeSku, '123456');
  assert.equal(exports.parseStoreImport(raw, 'different-id', 'lowes'), undefined);
  assert.equal(exports.parseStoreImport(raw, request.id, 'home_depot'), undefined);
  assert.equal(exports.parseStoreImport(raw.replace('www.lowes.com', 'www.lowes.com.example.org'), request.id, 'lowes'), undefined);
});

test('store extraction reads loaded product pages and rejects a listing URL with no product details', () => {
  const source = fs.readFileSync('EzBossImporter_chrome_extension/content.js', 'utf8');
  for (const [url, skuSelector, sku] of [
    ['https://www.homedepot.com/p/Example/123456789', '[data-testid="internet-number"]', '123456789'],
    ['https://www.lowes.com/pd/Example/123456', '[data-testid="product-item-number"]', '123456'],
  ]) {
    let onMessage;
    let productPage = true;
    vm.runInNewContext(source, {
      window: { location: new URL(url) },
      document: {
        body: { innerText: '' },
        querySelector(selector) {
          if (selector.includes('h1')) return { textContent: productPage ? 'Example product' : 'Access denied' };
          if (productPage && selector.includes(skuSelector)) return { textContent: sku };
          return null;
        },
        querySelectorAll: () => [],
      },
      console: { log() {}, warn() {}, error() {} },
      chrome: { runtime: { onMessage: { addListener: listener => { onMessage = listener; } } } },
    });
    onMessage({ action: 'getStoreProduct' }, {}, item => {
      assert.equal(item.name, 'Example product');
      assert.equal(item.sku, sku);
      assert.equal(item.price, '');
    });
    productPage = false;
    onMessage({ action: 'getStoreProduct' }, {}, item => assert.equal(item, null));
  }
});
