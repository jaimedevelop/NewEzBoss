import PurchaseOrderOwnership from './PurchaseOrderOwnership';
import { useAuthContext } from '../../../contexts/AuthContext';
import { addMissingPurchaseItems } from '../../../services/purchasing/purchasing.api';
import BusinessActionButton from '../../../mainComponents/ui/BusinessActionButton';
// src/pages/purchasing/components/PurchaseOrderModal.tsx

import React, { useState } from 'react';
import { X, ExternalLink, Truck, CheckCircle, XCircle, Edit2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import ModalPortal from '../../../mainComponents/ui/ModalPortal';
import type { PurchaseOrderWithId } from '../../../services/purchasing';
import { updatePOStatus, cancelPurchaseOrder, getPurchaseOrderById } from '../../../services/purchasing';
import PurchaseOrderStatusBadge from './PurchaseOrderStatusBadge';
import PurchaseOrderItemsTable from './PurchaseOrderItemsTable';
import ShoppingListTab from './ShoppingListTab';
import ReceivePurchaseModal from './ReceivePurchaseModal';

interface PurchaseOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEdit: (po: PurchaseOrderWithId) => void;
  purchaseOrder: PurchaseOrderWithId;
  projectId?: string;
  readOnly?: boolean;
  onChanged?: () => void;
  onDelete?: (poId: string) => Promise<void>;
}

const PurchaseOrderModal: React.FC<PurchaseOrderModalProps> = ({
  isOpen,
  onClose,
  onEdit,
  purchaseOrder: initialPO,
  projectId,
  readOnly = false,
  onChanged,
  onDelete,
}) => {
  const navigate = useNavigate();
  const { canPerform } = useAuthContext();
  const [activeTab, setActiveTab] = useState<'items' | 'details' | 'shopping'>('items');
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [purchaseOrder, setPurchaseOrder] = useState(initialPO);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; message: string }>();
  const linkedProjectId = projectId ?? purchaseOrder.linkedProjectId;

  if (!isOpen) return null;

  const addMissing = async () => {
    setBusy(true);
    setFeedback(undefined);
    try {
      const result = await addMissingPurchaseItems(linkedProjectId, purchaseOrder.id);
      if (result.addedItemCount) await refreshPOData();
      setFeedback({ error: false, message: result.addedItemCount
        ? 'Missing items added to purchase order.' : 'No missing products to add.' });
    } catch (error) {
      setFeedback({ error: true, message: error instanceof Error ? error.message : 'Missing items could not be added.' });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAsOrdered = async () => {
    if (confirm('Mark this purchase order as ordered?')) {
      const result = await updatePOStatus(purchaseOrder.id!, 'ordered');
      if (result.success) {
        await refreshPOData();
      } else {
        setFeedback({ error: true, message: result.error?.message ?? 'The order could not be submitted.' });
      }
    }
  };

  const handleCancel = async () => {
    const reason = prompt('Enter cancellation reason (optional):');
    if (reason !== null) {
      const result = await cancelPurchaseOrder(purchaseOrder.id!, reason || undefined);
      if (result.success) {
        await refreshPOData();
      } else {
        setFeedback({ error: true, message: result.error?.message ?? 'The order could not be cancelled.' });
      }
    }
  };

  const canMarkAsOrdered = purchaseOrder.status === 'pending';
  const canReceive = purchaseOrder.status === 'ordered' || purchaseOrder.status === 'partially-received';
  const canCancel = purchaseOrder.status === 'pending' || purchaseOrder.status === 'ordered' || purchaseOrder.status === 'partially-received';

  const refreshPOData = async () => {
    if (purchaseOrder.id) {
      const result = await getPurchaseOrderById(purchaseOrder.id);
      if (result.success && result.data) {
        setPurchaseOrder(result.data);
        onChanged?.();
      }
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-lg shadow-xl max-w-5xl w-full max-h-[90vh] flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-gray-200">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-2xl font-bold text-gray-900">{purchaseOrder.poNumber}</h2>
                <PurchaseOrderStatusBadge status={purchaseOrder.status} />
              </div>
              {purchaseOrder.estimateId || linkedProjectId ? <button
                onClick={() => navigate(purchaseOrder.estimateId ? `/estimates/${purchaseOrder.estimateId}` : `/projects/${encodeURIComponent(linkedProjectId!)}`)}
                className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 mt-1"
              >
                {purchaseOrder.estimateId ? `Estimate ${purchaseOrder.estimateNumber}` : purchaseOrder.projectName ?? 'Project'}
                <ExternalLink className="w-3 h-3" />
              </button> : <span className="text-sm text-gray-500">Unlinked</span>}
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>
          {!readOnly && !linkedProjectId && !purchaseOrder.estimateId && !purchaseOrder.workOrderId &&
            canPerform("write:purchasing") && (canPerform("read:projects") || canPerform("read:estimates")) &&
            <PurchaseOrderOwnership order={purchaseOrder} onSaved={refreshPOData} />}


          {/* Tabs */}
          <div className="flex gap-4 px-6 pt-4 border-b border-gray-200">
            <button
              onClick={() => setActiveTab('items')}
              className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${activeTab === 'items'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
            >
              Items ({purchaseOrder.items.length})
            </button>
            <button
              onClick={() => setActiveTab('details')}
              className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${activeTab === 'details'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
            >
              Details
            </button>
            <button
              onClick={() => setActiveTab('shopping')}
              className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${activeTab === 'shopping'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
            >
              Shopping List
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {feedback && <p className="mb-3 text-sm" role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
            {activeTab === 'items' && (
              <PurchaseOrderItemsTable items={purchaseOrder.items} />
            )}

            {activeTab === 'shopping' && (
              <ShoppingListTab purchaseOrder={purchaseOrder} />
            )}

            {activeTab === 'details' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Order Date</label>
                    <div className="text-gray-900">{purchaseOrder.orderDate}</div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Expected Delivery</label>
                    <div className="text-gray-900">{purchaseOrder.expectedDeliveryDate || 'Not set'}</div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Supplier</label>
                    <div className="text-gray-900">{purchaseOrder.supplier || 'Mixed/Not specified'}</div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Received Date</label>
                    <div className="text-gray-900">{purchaseOrder.receivedDate || 'Not received'}</div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                  <div className="text-gray-900 bg-gray-50 rounded-lg p-3">
                    {purchaseOrder.notes || 'No notes'}
                  </div>
                </div>

                {purchaseOrder.cancellationReason && (
                  <div>
                    <label className="block text-sm font-medium text-red-700 mb-1">Cancellation Reason</label>
                    <div className="text-red-900 bg-red-50 rounded-lg p-3">
                      {purchaseOrder.cancellationReason}
                    </div>
                  </div>
                )}

                <div className="bg-gray-50 rounded-lg p-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-sm text-gray-500">Subtotal</div>
                      <div className="text-lg font-medium text-gray-900">
                        ${purchaseOrder.subtotal.toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-sm text-gray-500">Tax ({purchaseOrder.taxRate}%)</div>
                      <div className="text-lg font-medium text-gray-900">
                        ${purchaseOrder.tax.toFixed(2)}
                      </div>
                    </div>
                    <div className="col-span-2 pt-4 border-t border-gray-200">
                      <div className="text-sm text-gray-500">Total</div>
                      <div className="text-2xl font-bold text-gray-900">
                        ${purchaseOrder.total.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-3 p-4 sm:p-6 border-t border-gray-200 bg-gray-50">
            {!readOnly && canMarkAsOrdered && (linkedProjectId || purchaseOrder.estimateId) &&
              <BusinessActionButton disabled={busy} capability="write:purchasing"
                requires={linkedProjectId ? ["read:projects", "read:inventory", "read:estimates"] : ["read:inventory", "read:estimates"]}
                className="rounded-lg border px-4 py-2" onClick={addMissing}>
                Add all missing items to purchase order
              </BusinessActionButton>}
            {!readOnly && onDelete && canMarkAsOrdered &&
              <BusinessActionButton disabled={busy} capability="write:purchasing" className="rounded-lg border px-4 py-2"
                onClick={async () => {
                  if (!confirm('Delete this draft purchase order?')) return;
                  setBusy(true);
                  try { await onDelete(purchaseOrder.id); onClose(); }
                  catch (error) { setFeedback({ error: true, message: error instanceof Error ? error.message : 'The order could not be deleted.' }); }
                  finally { setBusy(false); }
                }}>
                Delete draft
              </BusinessActionButton>}
            {!readOnly && <BusinessActionButton
              disabled={busy || purchaseOrder.status !== 'pending'}
              onClick={() => onEdit(purchaseOrder)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors" capability="write:purchasing" requires={["write:inventory"]}
            >
              <Edit2 className="w-4 h-4" />
              Edit P.O.
            </BusinessActionButton>}

            {!readOnly && canMarkAsOrdered && (
              <BusinessActionButton
                disabled={busy}
                onClick={handleMarkAsOrdered}
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700" capability="write:purchasing" requires={["write:inventory"]}
              >
                <Truck className="w-4 h-4" />
                Mark as Ordered
              </BusinessActionButton>
            )}

            {!readOnly && canReceive && (
              <BusinessActionButton
                disabled={busy}
                onClick={() => setShowReceiveModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700" capability="write:purchasing" requires={["write:inventory"]}
              >
                <CheckCircle className="w-4 h-4" />
                Mark as Received
              </BusinessActionButton>
            )}

            {!readOnly && canCancel && (
              <BusinessActionButton
                disabled={busy}
                onClick={handleCancel}
                className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700" capability="write:purchasing" requires={["write:inventory"]}
              >
                <XCircle className="w-4 h-4" />
                Cancel P.O.
              </BusinessActionButton>
            )}

            <button
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {/* Receive Modal */}
      {showReceiveModal && (
        <ReceivePurchaseModal
          isOpen={showReceiveModal}
          onClose={() => {
            setShowReceiveModal(false);
          }}
          onSuccess={refreshPOData}
          purchaseOrder={purchaseOrder}
        />
      )}
    </ModalPortal>
  );
};

export default PurchaseOrderModal;
