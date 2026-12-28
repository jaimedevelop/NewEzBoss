async function captureProduct() {
  const stores = { 'homedepot.com':'Home Depot', 'lowes.com':"Lowe's", 'ferguson.com':'Ferguson', 'winsupplyinc.com':'Winsupply' };
  const domain = location.hostname.split('.').slice(-2).join('.');
  const supplier = stores[domain];
  if (!supplier || location.protocol !== 'https:') return null;
  const scripts = [...document.querySelectorAll('script[type="application/ld+json"]')];
  const nodes = [];
  function collect(value) {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') {
      if (value['@type']) nodes.push(value);
      if (value['@graph']) collect(value['@graph']);
      if (value.mainEntity) collect(value.mainEntity);
      if (value.breadcrumb) collect(value.breadcrumb);
    }
  }
  for (const script of scripts) {
    try { collect(JSON.parse(script.textContent)); } catch { continue; }
  }
  const item = nodes.find(node => [node['@type']].flat().includes('Product')) || {};
  const text = document.querySelector('main')?.innerText || document.body.innerText;
  const match = pattern => text.match(pattern)?.[1]?.trim();
  const sku = match(/(?:Store SKU|Item)\s*#\s*:?\s*([\w.-]+)/i) || item.sku;
  const part = match(/\bPart\s*#\s*([\w.-]+)/i);
  const model = match(/Manufacturer Part\s*#\s*([^|\n]+)/i) || match(/Model\s*#\s*:?\s*([^|\n]+)/i) || item.model || item.mpn;
  const name = document.querySelector('h1')?.innerText.trim() || item.name || document.querySelector('meta[property="og:title"]')?.content;
  if (!name || !(item.name || sku || part || model)) return null;
  const selectors = {
    'Home Depot': '.price-format__main-price,[data-testid="price-format"]',
    "Lowe's": '[data-selector="price"],[data-testid="price"],.main-price',
    Ferguson: '.product-detail .sales, .product-price, .price .sales',
    Winsupply: '[data-testid="product-price"],.product-price'
  };
  const priceNode = [...document.querySelectorAll(selectors[supplier] + ',[itemprop="price"]')].find(el => el.getClientRects().length && el.innerText.includes('$'));
  const money = /\$\s*([\d,]+)(?:\.(\d{2,4})|\s+(\d{2})\b)/;
  const display = priceNode?.innerText || '';
  const pieces = priceNode ? [...priceNode.querySelectorAll('span,sup')].filter(el => !el.children.length).map(el => el.innerText.trim()).join(' ') : '';
  const candidates = [...text.matchAll(new RegExp(money.source, 'g'))];
  const amount = pieces.match(money) || display.match(money) || candidates.find(entry =>
    /^(?:\s*)(?:per|\/)\s*(?:\d+\s*)?(?:foot|feet|ft|each|ea)\b/i.test(text.slice(entry.index + entry[0].length))) ||
    (candidates.length === 1 ? candidates[0] : null);
  const offer = [item.offers].flat()[0];
  const price = amount ? amount[1].replaceAll(',', '') + '.' + (amount[2] || amount[3]) : String(offer?.price ?? '');
  const unit = amount?.input.slice(amount.index + amount[0].length).match(/^\s*(?:per|\/)\s*((?:\d+\s*)?(?:foot|feet|ft|each|ea|gallon|box|pack|piece|roll|lb))\b/i)?.[1]
    || match(/\$[\d.,\s]+(?:per|\/)\s*((?:\d+\s*)?(?:foot|feet|ft|each|ea|gallon|box|pack|piece|roll|lb))\b/i);
  const image = [item.image].flat()[0];
  let imageUrl = image?.url || image || document.querySelector('meta[property="og:image"]')?.content;
  if (supplier === 'Ferguson') {
    const itemId = location.pathname.match(/\/(\d+)\.html\/?$/i)?.[1] || String(sku || '');
    const candidates = [
      ...[item.image].flat().map(entry => entry?.url || entry?.contentUrl || entry),
      document.querySelector('meta[property="og:image"]')?.content,
      ...[...document.images].flatMap(img => [
        img.currentSrc, img.src, img.dataset.src, img.dataset.zoomImage,
        img.closest('a')?.href
      ])
    ];
    imageUrl = '';
    for (const candidate of candidates) {
      if (typeof candidate !== 'string' || !candidate) continue;
      let url;
      try { url = new URL(candidate, location.href); } catch { continue; }
      if (url.hostname !== 'i.ferg-img.com' || !/^https?:$/.test(url.protocol)) continue;
      const asset = url.pathname.match(/^\/i\/fergusonprod\/(\d+)_(.+)$/i);
      if (!asset || asset[1] !== itemId) continue;
      url.protocol = 'https:';
      if (/_primary$/i.test(url.pathname)) {
        url.search = '?fmt=auto';
        imageUrl = url.href;
        break;
      }
      if (!imageUrl) imageUrl = url.href;
    }
  }
  if (supplier === 'Home Depot' && typeof imageUrl === 'string') {
    const source = new URL(imageUrl, location.href);
    const sizeSuffix = /_(\d+)(?=\.(?:jpe?g|webp|png)$)/i;
    const originalWidth = Number(source.pathname.match(sizeSuffix)?.[1]);
    if (source.origin === 'https://images.thdstatic.com' && originalWidth < 1000) {
      // Only change the size suffix so the selected color and image stay the same.
      for (const width of [1000, 600]) {
        if (width <= originalWidth) continue;
        const candidate = new URL(source);
        candidate.pathname = source.pathname.replace(sizeSuffix, '_' + width);
        const loaded = await new Promise(resolve => {
          const probe = new Image();
          const timer = setTimeout(() => resolve(false), 3500);
          probe.onload = probe.onerror = () => {
            clearTimeout(timer);
            resolve(probe.naturalWidth >= width);
          };
          probe.src = candidate.href;
        });
        if (loaded) {
          imageUrl = candidate.href;
          break;
        }
      }
    }
  }
  const categories = nodes.find(node => node['@type'] === 'BreadcrumbList')?.itemListElement || [];
  const path = categories.map(row => row.name || row.item?.name).filter(value => value && !/^(home|all products)$/i.test(value) && value !== name);
  const length = match(/Selling Length:\s*(\d+(?:\.\d+)?\s*(?:ft|feet|foot))/i);
  const size = length || name.match(/\b\d+(?:\.\d+)?\s*(?:gal(?:lon)?|ft|oz)\b/i)?.[0];
  const factor = Number(unit?.match(/^\d+/)?.[0] || 1);
  const fields = {
    Supplier: supplier, 'Product Name': name, Brand: item.brand?.name || item.brand || document.querySelector('[itemprop="brand"]')?.innerText,
    Description: item.description || document.querySelector('meta[name="description"]')?.content,
    'SKU/Part Number': supplier === 'Ferguson' ? part || sku : sku, 'Item Number': sku, Model: model,
    Price: price, Unit: unit || offer?.priceSpecification?.unitText, 'Selling length': length,
    'Price per foot': price && /foot|feet|ft/i.test(unit) ? String(Number(price) / factor) : '',
    'Package quantity': match(/Package Quantity Info:\s*([^\n]+)/i),
    Trade: path[0], Section: path[1], Category: path[2], Subcategory: path[3], Type: item.category,
    'Size (Optional)': size, 'Product Image URL': imageUrl,
    'Product URL': location.origin + location.pathname, Captured: new Date().toLocaleString()
  };
  return Object.fromEntries(Object.entries(fields).filter(([,v]) => typeof v === 'string' || typeof v === 'number').map(([k,v]) => [k,String(v)]));
}
