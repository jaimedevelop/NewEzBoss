// src/hooks/collections/collectionView/useCategoryManagement.ts
import { useState, useCallback } from 'react';
import {
  Collection,
  CollectionContentType,
  CategoryTab,
  ItemSelection,
  addCategoryToCollection,
  removeCategoryFromCollection,
  createTabsFromSelection
} from '../../../services/collections';
import { CategorySelection } from '../../../pages/collections/components/CollectionCategorySelector';
import type { InventorySelectionItem } from '../../../services/inventory/selection';

interface HierarchicalCategoryItem {
  name: string;
  tradeId?: string;
  tradeName?: string;
  sectionId?: string;
  sectionName?: string;
  categoryId?: string;
  categoryName?: string;
  subcategoryId?: string;
  subcategoryName?: string;
}

export interface UseCategoryManagementResult {
  isUpdating: boolean;
  updateError: string | null;
  handleAddCategories: (
    collection: Collection,
    newSelection: CategorySelection,
    activeView: CollectionContentType,
    items: InventorySelectionItem[],
    liveSelections: Record<string, ItemSelection>
  ) => Promise<{
    updatedCollection: Collection;
    newSelections: Record<string, ItemSelection>;
  } | null>;
  handleRemoveCategory: (
    collection: Collection,
    categoryTabId: string,
    activeView: CollectionContentType
  ) => Collection | null;
  clearError: () => void;
}

const mergeCategoryItems = (
  existing: string[] | HierarchicalCategoryItem[],
  newItems: string[] | HierarchicalCategoryItem[]
): string[] | HierarchicalCategoryItem[] => {
  const isStringArray = (arr: any[]): arr is string[] =>
    arr.length === 0 || typeof arr[0] === 'string';

  if (isStringArray(existing) && isStringArray(newItems)) {
    return Array.from(new Set([...existing, ...newItems]));
  }

  const existingObjects = existing as HierarchicalCategoryItem[];
  const newObjects = newItems as HierarchicalCategoryItem[];
  const itemMap = new Map<string, HierarchicalCategoryItem>();

  existingObjects.forEach(item => {
    const key = `${item.name}|${item.tradeName || ''}|${item.sectionName || ''}|${item.categoryName || ''}`;
    itemMap.set(key, item);
  });

  newObjects.forEach(item => {
    const key = `${item.name}|${item.tradeName || ''}|${item.sectionName || ''}|${item.categoryName || ''}`;
    if (!itemMap.has(key)) itemMap.set(key, item);
  });

  return Array.from(itemMap.values());
};

// ─── Item grouping functions ────────────────────────────────────────────────

const groupItemsIntoTabs = (items: InventorySelectionItem[], type: CollectionContentType): CategoryTab[] => {
  const tabs = new Map<string, CategoryTab>();
  for (const item of items) {
    const section = item.sectionName ?? '';
    const category = item.categoryName ?? '';
    const id = `${section}-${category}`;
    let tab = tabs.get(id);
    if (!tab) {
      tab = {
        id, type, name: category, section, category,
        subcategories: [], itemIds: [],
        tradeName: type === 'products' ? item.tradeName || undefined : undefined,
      };
      tabs.set(id, tab);
    }
    tab.itemIds.push(String(item.id));
    const subcategory = item.subcategoryName;
    if (subcategory && !tab.subcategories.includes(subcategory)) tab.subcategories.push(subcategory);
  }
  return [...tabs.values()];
};

/**
 * Merge item-derived tabs with scaffold tabs from createTabsFromSelection.
 *
 * When a section is selected, createTabsFromSelection creates a single placeholder
 * tab (section name = category name). The real items belong to multiple categories
 * within that section. This function:
 *   1. Uses item-derived tabs as the source of truth for any section/category combo
 *      that has items.
 *   2. Keeps scaffold tabs (empty) for any category/subcategory selections that had
 *      no matching items — so the tab still appears in the UI.
 *   3. Discards section-placeholder tabs once real category tabs exist for that section.
 */
const mergeTabsWithScaffold = (
  itemTabs: CategoryTab[],
  scaffoldTabs: CategoryTab[]
): CategoryTab[] => {
  const result = new Map<string, CategoryTab>();

  // Add all item-derived tabs first (these are authoritative)
  itemTabs.forEach(tab => result.set(`${tab.section}-${tab.category}`, tab));

  // Add scaffold tabs only for explicit category/subcategory selections that
  // have no item-derived tab. Skip section-placeholder tabs entirely when
  // item tabs already cover that section.
  const sectionsWithItems = new Set(itemTabs.map(t => t.section));

  scaffoldTabs.forEach(tab => {
    const key = `${tab.section}-${tab.category}`;

    // Skip section placeholders when items already created real tabs for that section
    const isSectionPlaceholder = tab.section === tab.category;
    if (isSectionPlaceholder && sectionsWithItems.has(tab.section)) return;

    // Only keep scaffold if no item tab already covers this key
    if (!result.has(key)) result.set(key, tab);
  });

  return Array.from(result.values());
};

export const useCategoryManagement = (): UseCategoryManagementResult => {
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const handleAddCategories = useCallback(async (
    collection: Collection,
    newSelection: CategorySelection,
    activeView: CollectionContentType,
    items: InventorySelectionItem[],
    liveSelections: Record<string, ItemSelection>
  ) => {
    setIsUpdating(true);
    setUpdateError(null);

    try {
      const scaffoldTabs = createTabsFromSelection(newSelection, activeView);
      const newTabs = items.length
        ? mergeTabsWithScaffold(groupItemsIntoTabs(items, activeView), scaffoldTabs)
        : scaffoldTabs;
      const tabsById = new Map(newTabs.map(tab => [tab.id, tab]));

      // ─── Merge categorySelection ──────────────────────────────────────────

      const existingCategorySelection = collection.categorySelection || {
        trade: '', sections: [], categories: [], subcategories: [], types: [],
      };

      const mergedCategorySelection: CategorySelection = {
        trade: existingCategorySelection.trade || newSelection.trade,
        sections: mergeCategoryItems(
          existingCategorySelection.sections || [],
          newSelection.sections
        ) as any,
        categories: mergeCategoryItems(
          existingCategorySelection.categories || [],
          newSelection.categories
        ) as any,
        subcategories: mergeCategoryItems(
          existingCategorySelection.subcategories || [],
          newSelection.subcategories
        ) as any,
        types: mergeCategoryItems(
          existingCategorySelection.types || [],
          newSelection.types || []
        ) as any,
        description: newSelection.description || existingCategorySelection.description
      };

      // ─── Build ItemSelections for new items ───────────────────────────────

      const newSelectionsToMerge: Record<string, ItemSelection> = {};

      items.forEach(item => {
        const id = String(item.id);
        if (liveSelections[id]) return;

        const itemTab = tabsById.get(`${item.sectionName ?? ''}-${item.categoryName ?? ''}`);
        if (itemTab) {
          newSelectionsToMerge[id] = {
            isSelected: false,
            quantity: 1,
            categoryTabId: itemTab.id,
            addedAt: Date.now(),
            itemName: item.name,
            itemSku: item.sku ?? '',
            unitPrice: Number(item.unitPrice) || 0
          };
        }
      });

      const updatedCollection = addCategoryToCollection(
        collection,
        newTabs,
        newSelectionsToMerge,
        mergedCategorySelection,
        activeView
      );

      setIsUpdating(false);
      return { updatedCollection, newSelections: newSelectionsToMerge };

    } catch (error) {
      console.error('❌ Error adding categories:', error);
      setUpdateError(error instanceof Error ? error.message : 'Failed to update categories');
      setIsUpdating(false);
      return null;
    }
  }, []);

  const handleRemoveCategory = useCallback((
    collection: Collection,
    categoryTabId: string,
    activeView: CollectionContentType
  ) => {
    if (!window.confirm('Remove this category? All selected items will be unselected.')) {
      return null;
    }

    try {
      return removeCategoryFromCollection(collection, categoryTabId, activeView);
    } catch (error) {
      console.error('❌ Error removing category:', error);
      setUpdateError('Failed to remove category');
      return null;
    }
  }, []);

  const clearError = useCallback(() => setUpdateError(null), []);

  return { isUpdating, updateError, handleAddCategories, handleRemoveCategory, clearError };
};
