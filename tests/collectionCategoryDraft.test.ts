import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { addCategoryToCollection } from '../src/services/collections/collections.categories';
import type { CategoryTab, Collection, ItemSelection } from '../src/services/collections/collections.types';

test('adding a second drywall category before saving retains the first tab and quantity', async () => {
  const source = ts.createSourceFile(
    'CollectionView.tsx',
    readFileSync('src/pages/collections/components/CollectionView.tsx', 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let handler: ts.Expression | undefined;
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'handleCategoryEditComplete') {
      handler = node.initializer;
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(handler);
  const code = ts.transpileModule(`const add = ${handler.getText(source)};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText;

  const collection = { id: '1', laborCategoryTabs: [], laborSelections: {} } as unknown as Collection;
  const localTabs = { products: [], labor: [] as CategoryTab[], tools: [], equipment: [] };
  const liveSelections = { products: {}, labor: {} as Record<string, ItemSelection>, tools: {}, equipment: {} };
  let draft: Collection | undefined;
  const bindings = {
    collection,
    localTabs,
    liveSelections,
    activeView: 'labor',
    currentUser: { uid: 'owner' },
    isAddingCategoriesRef: { current: false },
    async handleAddCategories(base: Collection, tab: CategoryTab) {
      const newSelections = {
        [tab.itemIds[0]]: { isSelected: false, quantity: 1, categoryTabId: tab.id, addedAt: 1 },
      };
      return { updatedCollection: addCategoryToCollection(base, [tab], newSelections, {}, 'labor'), newSelections };
    },
    setLocalTabs(update: (tabs: typeof localTabs) => typeof localTabs) {
      Object.assign(localTabs, update(localTabs));
    },
    setLiveSelections(update: (selections: typeof liveSelections) => typeof liveSelections) {
      Object.assign(liveSelections, update(liveSelections));
    },
    categoryTabsUpdaterRef: { current: (_type: string, updated: Collection) => { draft = updated; } },
    setActiveCategoryTabIndex() {},
    handleUnsavedChanges() {},
    setShowCategoryEditor() {},
    setTimeout(callback: () => void) { callback(); },
  };
  const add = new Function(...Object.keys(bindings), `${code}\nreturn add;`)(...Object.values(bindings));
  const laborTab = (section: string, name: string, itemId: string): CategoryTab => ({
    id: section, type: 'labor', section, name, category: name, subcategories: [], itemIds: [itemId], tradeName: 'Drywall',
  });
  await add(laborTab('Ceiling', 'Drywall Ceiling Repair', '10'));
  liveSelections.labor['10'] = { ...liveSelections.labor['10'], isSelected: true, quantity: 3 };

  await add(laborTab('Walls', 'Drywall wall hole repair', '11'));

  assert.deepEqual(new Set(localTabs.labor.map(tab => tab.section)), new Set(['Ceiling', 'Walls']));
  assert.deepEqual(draft?.laborSelections['10'], liveSelections.labor['10']);
  assert.equal(draft?.laborSelections['11'].categoryTabId, 'Walls');
  assert.deepEqual(collection.laborCategoryTabs, []);
});
