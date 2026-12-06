import { getLaborItemsPage } from '../../services/inventory/labor/labor.queries';
import { getProductsPage } from '../../services/inventory/products/products.queries';
import { getCatalogUnitPrice } from '../../services/inventory/products/products.utils';
import { getToolsPage } from '../../services/inventory/tools/tool.queries';
import { getEquipmentPage } from '../../services/inventory/equipment/equipment.queries';
import type { LaborItem } from '../../services/inventory/labor/labor.types';
import type { HierarchyItemType, HierarchyLevel } from '../../services/categories/hierarchyApi';

export const inventoryTabs = [
  { kind: 'product', label: 'Products', singular: 'Product', color: 'border-orange-200 bg-orange-50 text-orange-900 aria-pressed:border-orange-700 aria-pressed:bg-orange-700 aria-pressed:text-white' },
  { kind: 'labor', label: 'Labor', singular: 'Labor', color: 'border-purple-200 bg-purple-50 text-purple-900 aria-pressed:border-purple-700 aria-pressed:bg-purple-700 aria-pressed:text-white' },
  { kind: 'tool', label: 'Tools', singular: 'Tool', color: 'border-blue-200 bg-blue-50 text-blue-900 aria-pressed:border-blue-700 aria-pressed:bg-blue-700 aria-pressed:text-white' },
  { kind: 'equipment', label: 'Equipment', singular: 'Equipment', color: 'border-green-200 bg-green-50 text-green-900 aria-pressed:border-green-700 aria-pressed:bg-green-700 aria-pressed:text-white' },
] as const;

const catalogLevels = ['trade', 'section', 'category', 'subcategory', 'type', 'size'] as const;
export function inventoryLevels(kind: HierarchyItemType): readonly HierarchyLevel[] {
  return catalogLevels.slice(0, kind === 'product' ? 6 : kind === 'labor' ? 3 : 4);
}

export type InventorySelection = { id?: string; name: string; description: string } &
  ({ kind: 'labor'; labor: LaborItem } | { kind: 'product' | 'tool' | 'equipment'; price: number });
export type CategoryFilters = Partial<Record<`${HierarchyLevel}Id`, string>>;

export async function searchInventory(kind: HierarchyItemType, filters: CategoryFilters, searchTerm: string, cursor?: string) {
  const query = { ...filters, searchTerm };
  switch (kind) {
    case 'labor': {
      const { data, error } = await getLaborItemsPage({ ...query, isActive: true }, cursor);
      return { items: data?.items.map((labor): InventorySelection => ({ ...labor, kind, labor })), nextCursor: data?.nextCursor, error };
    }
    case 'product': {
      const { data, error } = await getProductsPage(query, cursor);
      return { items: data?.items.map((item): InventorySelection => ({ ...item, kind, price: getCatalogUnitPrice(item) })), nextCursor: data?.nextCursor, error };
    }
    case 'tool': {
      const { data, error } = await getToolsPage(query, cursor);
      return { items: data?.items.map((item): InventorySelection => ({ ...item, kind, price: item.minimumCustomerCharge })), nextCursor: data?.nextCursor, error };
    }
    case 'equipment': {
      const { data, error } = await getEquipmentPage(query, cursor);
      return { items: data?.items.map((item): InventorySelection => ({ ...item, kind, price: item.minimumCustomerCharge })), nextCursor: data?.nextCursor, error };
    }
  }
}
