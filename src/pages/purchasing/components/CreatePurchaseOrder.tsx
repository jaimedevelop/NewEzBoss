import { PurchaseOrderOwnershipPicker } from './PurchaseOrderOwnership';
import { useAuthContext } from '../../../contexts/AuthContext';
import BusinessActionButton from '../../../mainComponents/ui/BusinessActionButton';
import { purchasingRequest } from '../../../services/purchasing/purchasing.api';
// src/pages/purchasing/components/CreatePurchaseOrder.tsx

import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Save,
  Plus,
  Package,
  ClipboardCheck,
  FolderOpen,
  Trash2,
  Calendar,
  FileText,
  Search,
  ShoppingCart,
  List
} from 'lucide-react';

import { getProcurementPreview, getProjectProductShortages, type ProcurementPreview } from '../../../services/purchasing/purchasing.inventory';
import { generateForEstimate } from '../../../services/purchasing/purchasing.mutations';
import { createPurchaseOrder, updatePurchaseOrder } from '../../../services/purchasing/purchasing.mutations';
import { getAllEstimates, type LineItem } from '../../../services/estimates';
import type { PurchaseOrderData, PurchaseOrderItem, PurchaseOrderWithId } from '../../../services/purchasing';
import { InventoryPickerModal } from '../../estimates/components/estimateDashboard/estimateTab/InventoryPickerModal';
import { CollectionImportModal } from '../../estimates/components/estimateDashboard/estimateTab/CollectionImportModal';
import ShoppingListTab from './ShoppingListTab';
import GeneratePurchaseOrderModal from '../../inventory/products/components/GeneratePurchaseOrderModal';
import { mergeReplenishmentItems } from '../../../services/purchasing/replenishmentItems';

interface CreatePurchaseOrderProps {
  onBack: () => void;
  onSuccess: () => void;
  editPO?: PurchaseOrderWithId;
  projectId?: string;
}

const CreatePurchaseOrder: React.FC<CreatePurchaseOrderProps> = ({ onBack, onSuccess, editPO, projectId = editPO?.linkedProjectId ?? undefined }) => {
  const [loading, setLoading] = useState(false);
  const { canPerform, accountKind } = useAuthContext();
  const [estimates, setEstimates] = useState<{id: string; estimateNumber: string; customerName?: string}[]>([]);
  const [showInventoryModal, setShowInventoryModal] = useState(false);
  const [showInventoryCheck, setShowInventoryCheck] = useState(false);
  const [showCollectionModal, setShowCollectionModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'items' | 'shopping'>('items');
  const [preview, setPreview] = useState<ProcurementPreview | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [addingMissing, setAddingMissing] = useState(false);
  const [missingFeedback, setMissingFeedback] = useState<{ error: boolean; message: string }>();

  // Form State
  const [projectTarget, setProjectTarget] = useState<Parameters<typeof PurchaseOrderOwnershipPicker>[0]['value']>();
  const [selectedEstimateId, setSelectedEstimateId] = useState<string>(editPO?.estimateId || '');
  const [orderDate, setOrderDate] = useState(editPO?.orderDate || new Date().toISOString().split('T')[0]);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(editPO?.expectedDeliveryDate || '');
  const [notes, setNotes] = useState(editPO?.notes || '');
  const [items, setItems] = useState<PurchaseOrderItem[]>(editPO?.items || []);
  const [taxRate, setTaxRate] = useState(editPO?.taxRate || 0);
  const [accountId] = useState(editPO?.accountId || '');
  const [hasAddedItems, setHasAddedItems] = useState(false);

  // Load estimates on mount
  useEffect(() => {
    const loadEstimates = async () => {
      try {
        const data = accountKind === 'owner' ? await getAllEstimates() : await purchasingRequest<{id: string; estimateNumber: string; customerName?: string}[]>("/purchase-orders/references/estimates");
        setEstimates(data);
      } catch (error) {
        console.error('Error loading estimates:', error);
      }
    };
    if (canPerform("read:estimates")) loadEstimates();

  }, []);

  useEffect(() => {
    let active = true; setPreview(null); setPreviewError('');
    if (selectedEstimateId && !editPO) getProcurementPreview(selectedEstimateId).then(value => { if (active) setPreview(value); }).catch(error => { if (active) setPreviewError(error.message); });
    return () => { active = false; };
  }, [selectedEstimateId, editPO]);

  const selectedEstimate = useMemo(() =>
    estimates.find(e => e.id === selectedEstimateId),
    [selectedEstimateId, estimates]
  );

  // Calculations
  const subtotal = useMemo(() =>
    items.reduce((sum, item) => sum + item.totalCost, 0),
    [items]
  );

  const tax = useMemo(() =>
    subtotal * (taxRate / 100),
    [subtotal, taxRate]
  );

  const total = useMemo(() =>
    subtotal + tax,
    [subtotal, tax]
  );

  const handleAddInventoryItems = (lineItems: LineItem[]) => {
    setItems(prevItems => {
      const newItems = [...prevItems]; // Create a copy of the current items

      lineItems.filter(li => li.type !== 'labor').forEach(li => {
        const type: PurchaseOrderItem['type'] = li.type === 'tool' || li.type === 'equipment' ? li.type : 'product';
        const productId = type === 'product' ? li.productId : li.itemId;
        const existingItemIndex = productId ? newItems.findIndex(item => item.productId === productId && item.type === type) : -1;

        if (existingItemIndex !== -1) {
          // Merge with existing item
          const existingItem = newItems[existingItemIndex];
          const newQuantityOrder = existingItem.quantityOrdered + li.quantity;
          const newQuantityNeeded = existingItem.quantityNeeded + li.quantity;

          newItems[existingItemIndex] = {
            ...existingItem,
            quantityOrdered: newQuantityOrder,
            quantityNeeded: newQuantityNeeded,
            totalCost: newQuantityOrder * existingItem.unitPrice
          };
        } else {
          // Add as new item
          newItems.push({
            id: `poi_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            productId: productId,
            type: productId ? type : 'manual',
            productName: li.description,
            sku: (li as any).sku,
            quantityNeeded: li.quantity,
            quantityOrdered: li.quantity,
            unitPrice: li.unitPrice,
            totalCost: li.quantity * li.unitPrice,
            quantityReceived: 0,
            isReceived: false,
          });
        }
      });

      return newItems;
    });
    setHasAddedItems(true);
  };

  const handleImportCollections = (lineItems: LineItem[]) => {
    setItems(prevItems => {
      const newItems = [...prevItems];

      lineItems.filter(li => li.type !== 'labor').forEach(li => {
        const type: PurchaseOrderItem['type'] = li.type === 'tool' || li.type === 'equipment' ? li.type : 'product';
        const productId = type === 'product' ? li.productId : li.itemId;
        const existingItemIndex = productId ? newItems.findIndex(item => item.productId === productId && item.type === type) : -1;

        if (existingItemIndex !== -1) {
          // Merge with existing item
          const existingItem = newItems[existingItemIndex];
          const newQuantityOrder = existingItem.quantityOrdered + li.quantity;
          const newQuantityNeeded = existingItem.quantityNeeded + li.quantity;

          newItems[existingItemIndex] = {
            ...existingItem,
            quantityOrdered: newQuantityOrder,
            quantityNeeded: newQuantityNeeded,
            totalCost: newQuantityOrder * existingItem.unitPrice
          };
        } else {
          // Add as new item
          newItems.push({
            id: `poi_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            productId: productId,
            type: productId ? type : 'manual',
            productName: li.description,
            sku: (li as any).sku,
            quantityNeeded: li.quantity,
            quantityOrdered: li.quantity,
            unitPrice: li.unitPrice,
            totalCost: li.quantity * li.unitPrice,
            quantityReceived: 0,
            isReceived: false,
          });
        }
      });

      return newItems;
    });
    setHasAddedItems(true);
  };

  const handleUpdateItem = (itemId: string, updates: Partial<PurchaseOrderItem>) => {
    setItems(prev => prev.map(item => {
      if (item.id === itemId) {
        const updated = { ...item, ...updates };
        updated.totalCost = updated.quantityOrdered * updated.unitPrice;
        return updated;
      }
      return item;
    }));
  };

  const handleRemoveItem = (itemId: string) => {
    setItems(prev => prev.filter(item => item.id !== itemId));
  };

  const addMissing = async () => {
    setAddingMissing(true);
    setMissingFeedback(undefined);
    try {
      const id = editPO?.id;
      const requirements = projectId && id
        ? await getProjectProductShortages(projectId, id)
        : (await getProcurementPreview(selectedEstimateId, id)).orderRequirements.map(line => ({
          productId: line.productId, name: line.name, quantity: line.orderQuantity, unitPrice: line.unitCost,
        }));
      const missing: PurchaseOrderItem[] = requirements.map(line => ({
        id: crypto.randomUUID(), productId: String(line.productId), type: 'product', productName: line.name,
        quantityNeeded: line.quantity, quantityOrdered: line.quantity, unitPrice: line.unitPrice,
        totalCost: line.quantity * line.unitPrice, quantityReceived: 0, isReceived: false,
      }));
      setItems(current => mergeReplenishmentItems(current, missing));
      setMissingFeedback({ error: false, message: missing.length ? 'Shortages checked against selected items.' : 'No missing products to add.' });
    } catch (error) {
      setMissingFeedback({ error: true, message: error instanceof Error ? error.message : 'Missing items could not be loaded.' });
    } finally {
      setAddingMissing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingMissing || loading) return;
    if (items.length === 0) {
      alert('Please add at least one item to the purchase order.');
      return;
    }

    setLoading(true);
    try {
      const poData: Partial<PurchaseOrderData> = {
        version: editPO?.version,
        estimateId: selectedEstimateId || '',
        projectId: selectedEstimateId ? undefined : projectId ?? projectTarget?.id,
        estimateNumber: selectedEstimate?.estimateNumber || (editPO?.estimateNumber || 'Manual'),
        customerName: selectedEstimate?.customerName || (editPO?.customerName || 'Manual Customer'),
        status: (editPO && !hasAddedItems) ? editPO.status : 'pending',
        items: items.map(item => ({
          ...item,
          type: item.type || (item.productId ? 'product' : 'manual')
        })),
        orderDate: orderDate || undefined,
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        subtotal,
        tax,
        taxRate,
        total,
        notes,
        accountId: accountId || undefined
      };

      let result;
      if (editPO) {
        result = await updatePurchaseOrder(editPO.id, poData as any);
      } else {
        result = await createPurchaseOrder(poData as PurchaseOrderData);
      }

      if (result.success) {
        onSuccess();
      } else {
        alert(`Failed to ${editPO ? 'update' : 'create'} purchase order: ` + (result.error?.message || result.error));
      }
    } catch (error) {
      console.error(`Error ${editPO ? 'updating' : 'creating'} PO:`, error);
      alert('An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-gray-600 hover:text-gray-900 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Back to {editPO ? 'Order' : 'Purchasing'}</span>
        </button>
        <BusinessActionButton
          onClick={handleSubmit}
          disabled={loading || items.length === 0}
          className="flex items-center gap-2 bg-orange-600 text-white px-6 py-2 rounded-lg hover:bg-orange-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-medium shadow-sm" capability="write:purchasing"
        >
          {loading ? (editPO ? 'Updating...' : 'Creating...') : (
            <>
              <Save className="w-5 h-5" />
              <span>{editPO ? 'Update Purchase Order' : 'Create Purchase Order'}</span>
            </>
          )}
        </BusinessActionButton>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* PO Details Form */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="bg-gray-50 px-6 py-4 border-b border-gray-200">
              <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-orange-600" />
                {editPO ? `Editing ${editPO.poNumber}` : 'PO Details'}
              </h3>
            </div>
            <div className="p-6 space-y-4">
              {!editPO && !projectId && canPerform("read:projects") && (
                <PurchaseOrderOwnershipPicker projectsOnly value={projectTarget}
                  onChange={target => { setProjectTarget(target); if (target) setSelectedEstimateId(''); }} />
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Link to Estimate (Optional)
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <select
                    disabled={!!editPO || addingMissing || !canPerform("read:estimates")}
                    value={selectedEstimateId}
                    onChange={(e) => { setSelectedEstimateId(e.target.value); if (e.target.value) setProjectTarget(undefined); setMissingFeedback(undefined); }}
                    className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500 appearance-none bg-white"
                  >
                    <option value="">No Estimate linked</option>
                    {estimates.map(est => (
                      <option key={est.id} value={est.id}>
                        {est.estimateNumber}{est.customerName ? ` - ${est.customerName}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedEstimateId && !editPO && <div className="space-y-2 rounded border p-3 text-sm">
                <p>Review the estimate shortages before adding them to this draft.</p>
                {previewError && <p role="alert">{previewError}</p>}
                {!preview && !previewError && <p>Loading shortage preview…</p>}
                {preview && <>
                  <p>{preview.orderRequirements.length} products need ordering; {preview.stockedRequirements.length} requirements are covered.</p>
                  {preview.orderRequirements.map(line => <p key={line.productId}>{line.name}: {line.orderQuantity} to order {line.priceMissing ? '(purchase price needs review)' : ''}</p>)}
                  {preview.stockedRequirements.filter(line => line.excessCommitment > 0).map(line => <p key={line.productId}>{line.name}: {line.excessCommitment} units exceed revised demand. Review and cancel unreceived commitments before replacing them.</p>)}
                  {!!(preview.unresolved.length || preview.unsupportedProcurement.length) && <p role="alert">Resolve missing references and tool/equipment requirements before generation.</p>}
                  <BusinessActionButton type="button" disabled={loading || !!preview.unresolved.length || !!preview.unsupportedProcurement.length} className="text-orange-700 underline" onClick={async () => {
                    setLoading(true); const result = await generateForEstimate(selectedEstimateId); setLoading(false);
                    if (result.success) onSuccess(); else setPreviewError(result.error?.message ?? String(result.error));
                  }} capability="write:purchasing" requires={["write:inventory", "manage:work-orders", "write:work-orders"]}>Generate approved estimate shortages / retry</BusinessActionButton>
                </>}
              </div>}

              {(selectedEstimateId || projectId) && <div className="space-y-2">
                <BusinessActionButton type="button" className="rounded-lg border px-3 py-2 text-sm"
                  disabled={addingMissing || loading} capability="write:purchasing"
                  requires={projectId ? ["read:projects", "read:inventory", "read:estimates"] : ["read:inventory", "read:estimates"]}
                  onClick={addMissing}>Add all missing items to purchase order</BusinessActionButton>
                {missingFeedback && <p className="text-sm" role={missingFeedback.error ? 'alert' : 'status'}>{missingFeedback.message}</p>}
              </div>}

              {/* Order Date */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Order Date (Optional)
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="date"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                  />
                </div>
              </div>

              {/* Expected Delivery */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Expected Delivery (Optional)
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input
                    type="date"
                    value={expectedDeliveryDate}
                    onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                    className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Notes
                </label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="Additional details for this order..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                />
              </div>

              {/* Tax Rate */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Tax Rate (%) (Optional)
                </label>
                <input
                  type="number"
                  value={taxRate}
                  onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                />
              </div>

              <p className="text-sm text-gray-500">Bank account selection is unavailable until accounts are migrated.</p>
            </div>
          </div>

          {/* Totals Summary */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
            <h3 className="font-semibold text-gray-900 border-b pb-2">Order Summary</h3>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Subtotal:</span>
                <span className="text-gray-900 font-medium">${subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Tax ({taxRate}%):</span>
                <span className="text-gray-900 font-medium">${tax.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-lg font-bold pt-2 border-t mt-2">
                <span className="text-gray-900">Total:</span>
                <span className="text-orange-600">${total.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Tabbed Content Area */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex flex-col min-h-[500px]">
            {/* Tabs Header */}
            <div className="flex border-b border-gray-200 bg-gray-50/50">
              <button
                onClick={() => setActiveTab('items')}
                className={`flex items-center gap-2 px-6 py-3 text-sm font-medium transition-colors ${activeTab === 'items'
                  ? 'border-b-2 border-orange-500 text-orange-600 bg-white'
                  : 'text-gray-500 hover:text-gray-700 hover:bg-gray-100'
                  }`}
              >
                <List className="w-4 h-4" />
                Order Items ({items.length})
              </button>
              <button
                onClick={() => setActiveTab('shopping')}
                className={`flex items-center gap-2 px-6 py-3 text-sm font-medium transition-colors ${activeTab === 'shopping'
                  ? 'border-b-2 border-orange-500 text-orange-600 bg-white'
                  : 'text-gray-500 hover:text-gray-700 hover:bg-gray-100'
                  }`}
              >
                <ShoppingCart className="w-4 h-4" />
                Shopping List
              </button>
            </div>

            {activeTab === 'items' ? (
              <>
                <div className="px-6 py-4 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                    <Package className="w-5 h-5 text-orange-600" />
                    Items In This Order
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setShowInventoryModal(true)}
                      className="flex items-center gap-2 px-3 py-1.5 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors text-sm font-medium"
                    >
                      <Plus className="w-4 h-4" />
                      Add Items
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowInventoryCheck(true)}
                      className="flex items-center gap-2 px-3 py-1.5 bg-orange-50 text-orange-600 rounded-lg hover:bg-orange-100 transition-colors text-sm font-medium"
                    >
                      <ClipboardCheck className="w-4 h-4" />
                      Inventory Check
                    </button>
                    <button
                      onClick={() => setShowCollectionModal(true)}
                      className="flex items-center gap-2 px-3 py-1.5 bg-indigo-50 text-indigo-600 rounded-lg hover:bg-indigo-100 transition-colors text-sm font-medium"
                    >
                      <FolderOpen className="w-4 h-4" />
                      Import Collection
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Item Name</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-24">Qty</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-32">Unit Price</th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider w-32">Total</th>
                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider w-16"></th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {items.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-6 py-12 text-center text-gray-500 italic">
                            No items added yet. Use 'Add Items', 'Inventory Check', or 'Import Collection' to begin.
                          </td>
                        </tr>
                      ) : (
                        items.map((item) => (
                          <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-6 py-4">
                              <div className="text-sm font-medium text-gray-900">{item.productName}</div>
                              {item.sku && <div className="text-xs text-gray-500">SKU: {item.sku}</div>}
                            </td>
                            <td className="px-6 py-4">
                              <input
                                type="number"
                                value={item.quantityOrdered}
                                onChange={(e) => handleUpdateItem(item.id, { quantityOrdered: parseFloat(e.target.value) || 0 })}
                                className="w-full px-2 py-1 border border-gray-300 rounded focus:ring-1 focus:ring-orange-500 focus:border-orange-500 text-sm"
                              />
                            </td>
                            <td className="px-6 py-4">
                              <div className="relative">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                                <input
                                  type="number"
                                  value={item.unitPrice}
                                  onChange={(e) => handleUpdateItem(item.id, { unitPrice: parseFloat(e.target.value) || 0 })}
                                  className="w-full pl-5 pr-2 py-1 border border-gray-300 rounded focus:ring-1 focus:ring-orange-500 focus:border-orange-500 text-sm"
                                />
                              </div>
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-gray-900">
                              ${item.totalCost.toFixed(2)}
                            </td>
                            <td className="px-6 py-4 text-right">
                              <BusinessActionButton
                                onClick={() => handleRemoveItem(item.id)}
                                className="text-red-400 hover:text-red-600 transition-colors p-1" capability="delete:purchasing"
                              >
                                <Trash2 className="w-4 h-4" />
                              </BusinessActionButton>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="p-6">
                <ShoppingListTab
                  purchaseOrder={{
                    items: items,
                  } as any}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      {showInventoryCheck && <GeneratePurchaseOrderModal
        onSaved={onSuccess}
        onClose={() => setShowInventoryCheck(false)}
        onAddItems={replenishmentItems => {
          setItems(current => mergeReplenishmentItems(current, replenishmentItems));
          setHasAddedItems(true);
        }}
      />}
      <InventoryPickerModal
        isOpen={showInventoryModal}
        onClose={() => setShowInventoryModal(false)}
        onAddItems={handleAddInventoryItems}
        allowedTypes={['product', 'tool', 'equipment']}
      />
      <CollectionImportModal
        isOpen={showCollectionModal}
        onClose={() => setShowCollectionModal(false)}
        onImport={handleImportCollections}
      />
    </div>
  );
};

export default CreatePurchaseOrder;
