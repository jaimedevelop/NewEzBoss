import test from 'node:test';
import assert from 'node:assert/strict';
import { convertCollectionToLineItems, convertInventoryItemToLineItem as convert } from '../src/services/estimates/estimates.inventory';
import { apiLineItemToLineItem, lineItemsToApiPayload } from '../src/services/estimates/estimates.mapper';
import { quoteDescription, quotePrice } from '../src/services/estimates/laborQuote';

const tile = { id: '5', name: 'DEM-INT-FLR-TIL', estimatedHours: 3, description: 'Removal',
  pricingProfiles: [
    { id: '1', name: 'Fixed', strategy: 'flat', baseRate: 50 },
    { id: '2', name: 'Tile', strategy: 'tiered', isDefault: true, unit: 'sqft', baseRate: 360, includedUnits: 100, overageRate: 3.6 },
    { id: '3', name: 'Hourly', strategy: 'hourly_passthrough', baseRate: 100 },
    { id: '4', name: 'Length', strategy: 'measured', unit: 'lnft', baseRate: 5, minimumCharge: 40 }
  ] };

test('default tier follows area, independent of labor hours, including fractional overages', () => {
  assert.equal(convert(tile, 'labor').laborQuote?.scope, 100);
  for (const [size, expected] of [[50,360], [100,360], [100.5,361.8], [150,540], [200,720], [300,1080]]) {
    const line = convert(tile, 'labor', size);
    assert.equal(line.quantity, 1);
    assert.equal(line.total, expected);
    assert.equal(line.description, 'Removal\nTile (' + size + ' sq ft)');
  }
});

test('explicit profile changes calculation, including minimum, hours and materials once', () => {
  const labor = { ...tile, materialEntries: [{name:'Bag', quantity:2, pricePerUnit:5}] };
  assert.equal(convert(labor, 'labor', 2, 'max', '1').total, 120);
  assert.equal(convert(labor, 'labor', undefined, 'max', '3').total, 310);
  assert.equal(convert(labor, 'labor', 2, 'max', '4').total, 50);
  assert.equal(convert(labor, 'labor', 10, 'max', '4').total, 60);
  assert.equal(convert(labor, 'labor', 150).total, 550);
  assert.throws(() => convert(tile, 'labor', 1, 'max', 'missing'));
  assert.throws(() => convert(tile, 'labor', 0));
});

test('saved pricing survives API mapping and quantity edits replace the old scope', () => {
  const payload = lineItemsToApiPayload([convert(tile, 'labor', 150)])[0];
  const line = apiLineItemToLineItem(JSON.parse(JSON.stringify({ ...payload, id: 22, estimateId: 1 })));
  const changed = { ...line.laborQuote!, scope: 80 };
  assert.equal(quotePrice(changed), 360);
  assert.equal(quoteDescription(line.description, changed, line.laborQuote), 'Removal\nTile (80 sq ft)');
});

test('collection labor uses allowance rather than workers and preserves fixed charges on edits', () => {
  const labor = { ...tile, pricingProfiles: [{ ...tile.pricingProfiles[1], additionalCharges: [{id:'haul',rate:15}] }] };
  const [line] = convertCollectionToLineItems({
    laborSelections: { '5': { isSelected:true, quantity:4, additionalScopeQuantities:{haul:2} } }
  } as any, {labor:{'5':labor as any}});
  assert.equal(line.total,390);
  assert.equal(line.laborQuote?.scope,100);
  assert.equal(quotePrice({...line.laborQuote!,scope:150}),570);
});
