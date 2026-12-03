import type { StoreResult, SupportedStore } from './store.types';

export const STORE_IMPORT_REQUEST = 'ezboss_store_import_request';
export const STORE_IMPORT_RESULT = 'ezboss_store_import_result';

export const storeNames = { home_depot: 'Home Depot', lowes: "Lowe's" };

export function storeProductUrl(value: string, store: SupportedStore): URL | undefined {
    try {
        const url = new URL(value);
        if (url.protocol !== 'https:' || url.port || url.username || url.password) return;
        const isHomeDepot = store === 'home_depot';
        const domain = isHomeDepot ? 'homedepot.com' : 'lowes.com';
        const path = isHomeDepot ? /^\/p\/(?:[a-z0-9_-]+\/)?\d{6,12}\/?$/i : /^\/pd\/(?:[a-z0-9_-]+\/)?\d{1,15}\/?$/i;
        if (![domain, `www.${domain}`].includes(url.hostname) || !path.test(url.pathname)) return;
        return new URL(url.pathname.replace(/\/$/, ''), `https://www.${domain}`);
    } catch {
        return;
    }
}

export function storeBrowseUrl(query: string, store: SupportedStore): string {
    const value = query.trim();
    const product = storeProductUrl(value, store);
    if (product) return product.href;
    if (store === 'lowes') return `https://www.lowes.com/search?searchTerm=${encodeURIComponent(value)}`;
    const internetNumber = /^(?:internet\s*#?\s*)?(\d{9})$/i.exec(value)?.[1];
    return internetNumber ? `https://www.homedepot.com/p/${internetNumber}` : `https://www.homedepot.com/s/${encodeURIComponent(value)}`;
}

export function parseStoreImport(raw: string, requestId: string, store: SupportedStore): StoreResult | undefined {
    if (raw.length > 20_000) return;
    try {
        const data = JSON.parse(raw);
        if (data.requestId !== requestId || typeof data.url !== 'string' || data.url.length > 2048 ||
            typeof data.name !== 'string' || !data.name.trim() || data.name.length > 500) return;
        const url = storeProductUrl(data.url, store);
        if (!url) return;
        const number = url.pathname.slice(url.pathname.lastIndexOf('/') + 1);
        const sku = typeof data.sku === 'string' && data.sku.trim().length <= 200 ? data.sku.trim() || number : number;
        const price = typeof data.price === 'string' && /^\d{1,9}(\.\d{1,2})?$/.test(data.price) ? Number(data.price) : null;
        let imageUrl: string | undefined;
        if (typeof data.imageUrl === 'string' && data.imageUrl.length <= 2048) {
            try {
                const image = new URL(data.imageUrl);
                if (image.protocol === 'https:' && !image.username && !image.password) imageUrl = image.href;
            } catch { /* The image is optional. */ }
        }
        return {
            itemId: `${store}:${number}`, store, storeName: storeNames[store], name: data.name.trim(),
            sku, price, imageUrl, sourceUrl: url.href, observedAt: new Date().toISOString(),
            description: '', brand: '',
            internetNumber: store === 'home_depot' ? number : undefined,
            storeSku: store === 'lowes' ? sku : undefined,
        };
    } catch {
        return;
    }
}
