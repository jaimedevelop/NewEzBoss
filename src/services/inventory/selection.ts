import type { CategorySelection, CollectionContentType } from '../collections/collections.types';
import { inventoryApiRequest } from './inventoryApi';

export interface InventorySelectionItem {
  id: number;
  name: string;
  sectionName: string | null;
  categoryName: string | null;
  tradeName: string | null;
  sectionId: number | null;
  categoryId: number | null;
  subcategoryId?: number | null;
  subcategoryName?: string | null;
  typeId?: number | null;
  sku?: string | null;
  unitPrice?: string | number;
}

type SelectionPage = {
  items: InventorySelectionItem[];
  nextAfterId: number | null;
  hasMore: boolean;
};

export async function getInventorySelectionItems(
  kind: CollectionContentType, selection: CategorySelection, maxItems?: number,
): Promise<InventorySelectionItem[]> {
  const items: InventorySelectionItem[] = [];
  let afterId = 0;
  do {
    const page = await inventoryApiRequest<SelectionPage>(`/inventory/selection/${kind}`, {
      method: 'POST',
      body: JSON.stringify({ selection, afterId, limit: maxItems ? Math.min(maxItems - items.length, 500) : 500 }),
    });
    items.push(...page.items);
    if (!page.hasMore || !page.nextAfterId || (maxItems && items.length >= maxItems)) break;
    afterId = page.nextAfterId;
  } while (true);
  return items;
}

export async function getInventorySelectionIds(
  kind: CollectionContentType, selection: CategorySelection, maxItems?: number,
): Promise<string[]> {
  return (await getInventorySelectionItems(kind, selection, maxItems)).map(item => String(item.id));
}
