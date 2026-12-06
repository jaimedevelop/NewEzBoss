// Treat scraped fields and extension storage as untrusted.
function safeSuppliers(value) {
  return Array.isArray(value) ? value.slice(0, 50).filter(s => s &&
    typeof s.supplier === 'string' && s.supplier.length > 0 && s.supplier.length <= 100 &&
    typeof s.sku === 'string' && s.sku.length <= 200 &&
    typeof s.price === 'string' && /^\d{1,9}(\.\d{1,2})?$/.test(s.price)
  ).map(s => ({ ...s, imageUrl: safeImage(s.imageUrl) })) : [];
}
function safeImage(value) {
  try { const u = new URL(value); return typeof value === 'string' && value.length <= 2048 && u.protocol === 'https:' && !u.username && !u.password ? u.href : null; }
  catch { return null; }
}
function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function appOrigin(value) {
  try { const u = new URL(value); return ['https://ezboss.pro', 'https://www.ezboss.pro', 'https://alpha.ezboss.pro', 'http://localhost:5173'].includes(u.origin) && !u.username && !u.password ? u.origin : null; }
  catch { return null; }
}
function activeProductStore(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return;
    if (['homedepot.com', 'www.homedepot.com'].includes(url.hostname) &&
        /^\/p\/(?:[a-z0-9_-]+\/)?\d{6,12}\/?$/i.test(url.pathname)) return 'home_depot';
    if (['lowes.com', 'www.lowes.com'].includes(url.hostname) &&
        /^\/pd\/(?:[a-z0-9_-]+\/)?\d{1,15}\/?$/i.test(url.pathname)) return 'lowes';
  } catch { /* Unsupported tab. */ }
}

async function findStoreImportTargets(tabs) {
  const targets = [];
  for (const tab of tabs) {
    const origin = appOrigin(tab.url);
    if (!origin) continue;
    const path = new URL(tab.url).pathname.replace(/\/$/, '');
    if (!['/products', '/inventory/products'].includes(path)) continue;
    try {
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (origin, path) => {
          if (location.origin !== origin || location.pathname.replace(/\/$/, '') !== path) return null;
          return JSON.parse(sessionStorage.getItem('ezboss_store_import_request'));
        },
        args: [origin, path],
      });
      const request = frame?.result;
      if (['home_depot', 'lowes'].includes(request?.store) &&
          typeof request.id === 'string' && request.expiresAt > Date.now()) {
        targets.push({ tab, request, origin, path });
      }
    } catch { /* The tab may have closed or navigated. */ }
  }
  return targets;
}

async function sendStoreProduct() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const active = tabs.find(tab => tab.active);
  const store = activeProductStore(active?.url);
  if (!store) return 'Open a Home Depot or Lowe’s product page first.';

  const targets = (await findStoreImportTargets(tabs)).filter(target => target.request.store === store);
  if (!targets.length) return 'Open Add From Store in EzBoss and select this retailer.';
  if (targets.length > 1) return 'Close the extra Add From Store modals and try again.';
  return deliverStoreProduct(active, targets[0]);
}

async function deliverStoreProduct(source, { tab, request, origin, path }) {
  const product = await chrome.tabs.sendMessage(source.id, { action: 'getStoreProduct' }, { frameId: 0 });
  if (!product || activeProductStore(product.url) !== request.store || new URL(product.url).pathname !== new URL(source.url).pathname) {
    return 'No product details found on this page. Open the product listing and try again.';
  }
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (origin, path, request, product) => {
      if (location.origin !== origin || location.pathname.replace(/\/$/, '') !== path) return false;
      const current = JSON.parse(sessionStorage.getItem('ezboss_store_import_request'));
      if (current?.id !== request.id || current.store !== request.store || current.expiresAt <= Date.now()) return false;
      sessionStorage.setItem('ezboss_store_import_result', JSON.stringify({ ...product, requestId: request.id }));
      return true;
    },
    args: [origin, path, request, product],
  });
  if (!frame?.result) return 'Reopen Add From Store and try again.';
  await chrome.tabs.update(tab.id, { active: true });
  window.close();
}

document.getElementById('sendStoreProduct').addEventListener('click', async event => {
  const button = event.currentTarget;
  const status = document.getElementById('storeProductStatus');
  button.disabled = true;
  try {
    status.textContent = (await sendStoreProduct()) ?? '';
  } catch {
    status.textContent = 'Could not read the product. Refresh the store tab and try again.';
  } finally {
    button.disabled = false;
  }
});

// Tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tabName = btn.dataset.tab;

    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.getElementById(`tab-${tabName}`).classList.add('active');

    if (tabName === 'collect') {
      loadCollectedSuppliers();
    }
  });
});

// Load settings
chrome.storage.local.get(['ezbossUrl', 'autoOpenEzboss', 'includeImages'], (result) => {
  if (result.ezbossUrl) {
    document.getElementById('ezbossUrl').value = result.ezbossUrl;
  }
  if (result.autoOpenEzboss !== undefined) {
    document.getElementById('autoOpenEzboss').checked = result.autoOpenEzboss;
  }
  if (result.includeImages !== undefined) {
    document.getElementById('includeImages').checked = result.includeImages;
  }
});

// Save settings
document.getElementById('saveSettings').addEventListener('click', () => {
  const ezbossUrl = document.getElementById('ezbossUrl').value;
  const autoOpenEzboss = document.getElementById('autoOpenEzboss').checked;
  const includeImages = document.getElementById('includeImages').checked;

  chrome.storage.local.set({
    ezbossUrl,
    autoOpenEzboss,
    includeImages
  }, () => {
    const btn = document.getElementById('saveSettings');
    const originalText = btn.textContent;
    btn.textContent = '✓ Saved!';
    btn.style.background = 'linear-gradient(135deg, #28a745 0%, #20c997 100%)';

    setTimeout(() => {
      btn.textContent = originalText;
      btn.style.background = '';
    }, 2000);
  });
});

// Storage key for collected suppliers
const STORAGE_KEY = 'collectedSuppliers';

// Scan all open tabs for supplier data
document.getElementById('scanTabs').addEventListener('click', async () => {
  const btn = document.getElementById('scanTabs');
  const originalHTML = btn.innerHTML;
  btn.innerHTML = '<span class="btn-icon">⏳</span> Scanning...';
  btn.disabled = true;

  try {
    // Get all tabs
    const tabs = await chrome.tabs.query({ currentWindow: true });

    // Filter for product pages (broadened)
    const productTabs = tabs.filter(tab =>
      tab.url && (
        tab.url.includes('homedepot.com') ||
        tab.url.includes('lowes.com') ||
        tab.url.includes('ferguson.com') ||
        tab.url.includes('winsupplyinc.com') ||
        tab.url.includes('hydrologicsupply.com') ||
        tab.url.includes('/p/') ||
        tab.url.includes('/pd/') ||
        tab.url.includes('/product/')
      ) && !tab.url.includes('google.com')
    );

    if (productTabs.length === 0) {
      alert('No supplier product pages found in open tabs.\n\nPlease open product pages from:\n- Home Depot\n- Lowe\'s\n- Ferguson\n- Hydrologic/Winsupply');
      btn.innerHTML = originalHTML;
      btn.disabled = false;
      return;
    }

    // Collect data from each tab
    const suppliers = [];

    for (const tab of productTabs) {
      try {
        const response = await chrome.tabs.sendMessage(tab.id, { action: 'getProductData' });

        if (response && response.productData && !response.productData.error) {
          const data = response.productData;

          // Store only supplier-specific data
          suppliers.push({
            supplier: data.supplier,
            sku: data.sku,
            price: data.price,
            imageUrl: data.imageUrl,
            url: data.url,
            timestamp: Date.now()
          });
        }
      } catch (error) {
        console.log(`Could not extract from tab: ${tab.url}`);
      }
    }

    if (suppliers.length === 0) {
      alert('Could not extract data from any tabs.\n\nTry refreshing the product pages and scanning again.');
      btn.innerHTML = originalHTML;
      btn.disabled = false;
      return;
    }

    // Store collected suppliers
    chrome.storage.local.set({ [STORAGE_KEY]: suppliers }, () => {
      btn.innerHTML = `<span class="btn-icon">✓</span> Found ${suppliers.length} Supplier${suppliers.length > 1 ? 's' : ''}`;
      loadCollectedSuppliers();

      setTimeout(() => {
        btn.innerHTML = originalHTML;
        btn.disabled = false;
      }, 2000);
    });

  } catch (error) {
    console.error('Scan error:', error);
    btn.innerHTML = originalHTML;
    btn.disabled = false;
    alert('Error scanning tabs. Please try again.');
  }
});

// Load and display collected suppliers
function loadCollectedSuppliers() {
  chrome.storage.local.get([STORAGE_KEY], (result) => {
    const suppliers = safeSuppliers(result[STORAGE_KEY]);
    const container = document.getElementById('collectedSuppliers');
    const emptyState = document.getElementById('emptyState');
    const suppliersList = document.getElementById('suppliersList');
    const supplierCount = document.getElementById('supplierCount');
    const imageSelection = document.getElementById('imageSelection');
    const imageOptions = document.getElementById('imageOptions');

    if (suppliers.length === 0) {
      container.classList.add('hidden');
      emptyState.classList.remove('hidden');
      return;
    }

    container.classList.remove('hidden');
    emptyState.classList.add('hidden');
    supplierCount.textContent = suppliers.length;

    // Display suppliers
    suppliersList.innerHTML = '';

    suppliers.forEach((supplier, index) => {
      const card = document.createElement('div');
      card.className = 'supplier-card';
      const main = node('div', undefined, 'supplier-main');
      main.appendChild(node('div', supplier.supplier, 'supplier-badge'));
      const details = node('div', undefined, 'supplier-details');
      for (const [label, value] of [['SKU:', supplier.sku || 'N/A'], ['Price:', '$' + supplier.price]]) {
        const row = node('div', undefined, 'supplier-detail-row');
        row.append(node('strong', label), node('span', value));
        details.appendChild(row);
      }
      main.appendChild(details);
      const remove = node('button', '🗑️', 'btn-icon-only');
      remove.title = 'Remove';
      remove.addEventListener('click', () => deleteSupplier(index));
      card.append(main, remove);

      suppliersList.appendChild(card);
    });

    // Show image selection if any supplier has images
    const suppliersWithImages = suppliers.filter(s => s.imageUrl);

    if (suppliersWithImages.length > 0) {
      imageSelection.classList.remove('hidden');
      imageOptions.innerHTML = '';

      suppliersWithImages.forEach((supplier, index) => {
        const option = document.createElement('label');
        option.className = 'image-option';
        const radio = node('input');
        radio.type = 'radio'; radio.name = 'selectedImage'; radio.value = String(index); radio.checked = index === 0;
        const image = node('img');
        image.src = supplier.imageUrl; image.alt = supplier.supplier; image.referrerPolicy = 'no-referrer';
        image.addEventListener('error', () => { option.style.display = 'none'; });
        option.append(radio, image, node('span', supplier.supplier));
        imageOptions.appendChild(option);
      });
    } else {
      imageSelection.classList.add('hidden');
    }
  });
}

// Delete supplier
function deleteSupplier(index) {
  chrome.storage.local.get([STORAGE_KEY], (result) => {
    const suppliers = safeSuppliers(result[STORAGE_KEY]);
    suppliers.splice(index, 1);
    chrome.storage.local.set({ [STORAGE_KEY]: suppliers }, () => {
      loadCollectedSuppliers();
    });
  });
}

// Clear all collected suppliers
document.getElementById('clearCollected').addEventListener('click', () => {
  if (confirm('Clear all collected suppliers?')) {
    chrome.storage.local.set({ [STORAGE_KEY]: [] }, () => {
      loadCollectedSuppliers();
    });
  }
});

// Send supplier data to EzBoss
document.getElementById('sendToEzboss').addEventListener('click', () => {
  return chrome.storage.local.get([STORAGE_KEY, 'ezbossUrl', 'includeImages'], async (result) => {
    console.log('🚀 [POPUP] Send button clicked');
    const suppliers = safeSuppliers(result[STORAGE_KEY]);
    console.log('📊 [POPUP] Suppliers to send:', suppliers);

    if (suppliers.length === 0) {
      alert('No suppliers to send');
      return;
    }

    try {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      const targets = await findStoreImportTargets(tabs);
      if (targets.length > 1) {
        alert('Close the extra Add From Store modals and try again.');
        return;
      }
      if (targets.length === 1) {
        const [target] = targets;
        const scannedUrls = new Set(suppliers.map(supplier => supplier.url));
        const matches = tabs.filter(tab => scannedUrls.has(tab.url) && activeProductStore(tab.url) === target.request.store);
        if (matches.length !== 1) {
          alert(matches.length
            ? 'Leave one matching product in the scan, or use Send Product to Add From Store from the product tab you want.'
            : 'Keep the matching product tab open and scan again.');
          return;
        }
        const failure = await deliverStoreProduct(matches[0], target);
        if (failure) alert(failure);
        return;
      }
    } catch (error) {
      console.error('Could not send the scanned product:', error);
      alert('Could not send the scanned product. Refresh the store tab and scan again.');
      return;
    }

    // Get selected image
    let selectedImage = null;
    const imageRadios = document.querySelectorAll('input[name="selectedImage"]');
    imageRadios.forEach((radio, idx) => {
      if (radio.checked) {
        const suppliersWithImages = suppliers.filter(s => s.imageUrl);
        if (suppliersWithImages[idx]) {
          selectedImage = suppliersWithImages[idx].imageUrl;
        }
      }
    });

    // Prepare supplier data package
    const supplierData = {
      suppliers: suppliers.map(s => ({
        supplier: s.supplier,
        sku: s.sku,
        price: s.price
      })),
      selectedImage: result.includeImages ? selectedImage : null,
      timestamp: Date.now()
    };

    console.log('📦 [POPUP] Supplier data package:', supplierData);

    // Open or focus EzBoss tab first (navigate to products page where the importer modal is)
    const ezbossUrl = appOrigin(result.ezbossUrl || 'http://localhost:5173');
    if (!ezbossUrl) { alert('Choose a supported EzBoss app origin.'); return; }
    const productsPageUrl = `${ezbossUrl}/inventory/products`;
    console.log('🌐 [POPUP] Target URL:', productsPageUrl);

    // Check if EzBoss tab is already open
    const tabs = await chrome.tabs.query({});
    let ezbossTab = tabs.find(tab => tab.url && new URL(tab.url).origin === ezbossUrl);
    console.log('🔍 [POPUP] Found existing tab:', ezbossTab ? 'Yes' : 'No');

    try {
      if (ezbossTab) {
        // IMPORTANT: Inject data FIRST, then navigate
        console.log('💉 [POPUP] Injecting data into existing tab:', ezbossTab.id);
        await chrome.scripting.executeScript({
          target: { tabId: ezbossTab.id },
          func: (origin, data) => {
            if (location.origin !== origin) throw new Error("EzBoss origin changed");
            console.log('📦 Extension injecting supplier data:', data);
            localStorage.setItem('ezboss_supplier_data', JSON.stringify(data));
            console.log('✅ Data stored in localStorage');
          },
          args: [ezbossUrl, supplierData]
        });

        // NOW navigate to products page and focus
        console.log('➡️ [POPUP] Navigating to products page');
        await chrome.tabs.update(ezbossTab.id, { url: productsPageUrl, active: true });
        await chrome.windows.update(ezbossTab.windowId, { focused: true });
      } else {
        // For new tab: Create tab pointing to home first, inject data, then navigate
        console.log('➕ [POPUP] Creating new tab');
        const newTab = await chrome.tabs.create({ url: ezbossUrl, active: true });
        ezbossTab = newTab;

        // Wait for tab to load
        await new Promise(resolve => setTimeout(resolve, 1000));

        // Inject data into the new tab
        console.log('💉 [POPUP] Injecting data into new tab:', ezbossTab.id);
        await chrome.scripting.executeScript({
          target: { tabId: ezbossTab.id },
          func: (origin, data) => {
            if (location.origin !== origin) throw new Error("EzBoss origin changed");
            console.log('📦 Extension injecting supplier data:', data);
            localStorage.setItem('ezboss_supplier_data', JSON.stringify(data));
            console.log('✅ Data stored in localStorage');
          },
          args: [ezbossUrl, supplierData]
        });

        // NOW navigate to products page
        console.log('➡️ [POPUP] Navigating to products page');
        await chrome.tabs.update(ezbossTab.id, { url: productsPageUrl });
      }

      console.log('✅ [POPUP] Data injection successful');

      // Clear collected suppliers
      chrome.storage.local.set({ [STORAGE_KEY]: [] });

      // Show success and close popup
      alert(`✓ Sent ${suppliers.length} supplier${suppliers.length > 1 ? 's' : ''} to EzBoss!`);
      window.close();
    } catch (error) {
      console.error('❌ [POPUP] Error injecting data:', error);
      alert('Error sending data to EzBoss. Please try again.');
    }
  });
});

// ============================================
// MANUAL SUPPLIER ADDITION
// ============================================

document.getElementById('addManualSupplier').addEventListener('click', () => {
  const supplier = document.getElementById('manualSupplier').value.trim();
  const sku = document.getElementById('manualSku').value.trim();
  const price = document.getElementById('manualPrice').value.trim();
  const imageUrl = document.getElementById('manualImageUrl').value.trim();

  // Validation
  if (!supplier) {
    alert('Please enter a supplier name');
    return;
  }
  if (!sku) {
    alert('Please enter a SKU or Item Number');
    return;
  }
  if (!price || parseFloat(price) <= 0) {
    alert('Please enter a valid price');
    return;
  }

  // Add to collected suppliers
  chrome.storage.local.get([STORAGE_KEY], (result) => {
    const suppliers = safeSuppliers(result[STORAGE_KEY]);

    suppliers.push({
      supplier: supplier,
      sku: sku,
      price: parseFloat(price).toFixed(2),
      imageUrl: imageUrl || null,
      url: '',
      timestamp: Date.now(),
      source: 'manual'
    });

    chrome.storage.local.set({ [STORAGE_KEY]: suppliers }, () => {
      // Show success
      const infoBox = document.getElementById('manualCollectedInfo');
      infoBox.classList.remove('hidden');

      // Clear form
      clearManualForm();

      setTimeout(() => {
        infoBox.classList.add('hidden');
      }, 3000);
    });
  });
});

document.getElementById('clearManual').addEventListener('click', clearManualForm);

function clearManualForm() {
  document.getElementById('manualSupplier').value = '';
  document.getElementById('manualSku').value = '';
  document.getElementById('manualPrice').value = '';
  document.getElementById('manualImageUrl').value = '';
}

// Load collected suppliers on popup open
loadCollectedSuppliers();