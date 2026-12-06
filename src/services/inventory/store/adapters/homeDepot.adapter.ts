import type { StoreResult } from '../store.types';
import { inventoryApiRequest } from '../../inventoryApi';

export async function searchHomeDepot(query: string, zipCode?: string): Promise<StoreResult[]> {
    const response = await inventoryApiRequest<{ results: StoreResult[] }>('/inventory/store-search', {
        method: 'POST',
        body: JSON.stringify({ query, store: 'home_depot', zipCode }),
    });
    return response.results;
}

export type HomeDepotLink = { title: string; url: string };

export async function searchHomeDepotLinks(query: string): Promise<HomeDepotLink[]> {
    const response = await inventoryApiRequest<{ links: HomeDepotLink[] }>('/inventory/store-search', {
        method: 'POST',
        body: JSON.stringify({ query, store: 'home_depot', mode: 'links' }),
    });
    return response.links;
}
