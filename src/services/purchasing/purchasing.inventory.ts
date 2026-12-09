import { purchasingRequest } from './purchasing.api';
export interface ProcurementRequirement { available: number; reservedQuantity: number; issuedQuantity: number; unit?: string; productId: number; name: string; required: number; shortage: number; orderQuantity: number; unitCost: number; priceMissing: boolean; ownOutstandingOrder: number; excessCommitment: number; }
export interface ProcurementPreview { workOrderStatus: string | null; purchaseOrders: Array<{ id: string; status: string }>; stockedRequirements: ProcurementRequirement[]; orderRequirements: ProcurementRequirement[]; unresolved: unknown[]; unsupportedProcurement: unknown[]; poNeeded: boolean; }
export const getProcurementPreview = (estimateId: string, orderId?: string) =>
  purchasingRequest<ProcurementPreview>(`/purchase-orders/estimates/${encodeURIComponent(estimateId)}/procurement-preview${orderId ? `?${new URLSearchParams({ orderId })}` : ''}`);

export const getProjectProductShortages = (projectId: string, orderId: string) =>
  purchasingRequest<Array<{ productId: number; quantity: number; name: string; unitPrice: number }>>(
    `/projects/${encodeURIComponent(projectId)}/inventory/missing-items?${new URLSearchParams({ orderId })}`,
  );
