// src/services/estimates/estimates.types.ts

import { PaymentSchedule } from './PaymentScheduleModal.types';

// ============================================================================
// LINE ITEMS
// ============================================================================

/**
 * Line item for estimate/invoice
 */
export interface LineItem {
  pricesRedacted?: boolean;
  laborQuote?: import('./laborQuote').LaborQuote;
  id: string;
  name?: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;

  // ✅ ADDED: Optional fields for enhanced functionality
  notes?: string;
  productId?: string;  // Link to inventory
  laborId?: string;    // Link to labor items
  type?: 'product' | 'labor' | 'tool' | 'equipment' | 'custom' | 'manual';

  isDuplicate?: boolean;  // Will be set dynamically for display
  adjustmentKind?: 'group' | 'type' | null;
  itemId?: string;
  groupId?: string;    // Link to a group in estimate.groups
  collectionId?: string;   // ID of the collection it was imported from
  collectionName?: string; // Name of the collection it was imported from
}

/**
 * ✅ ADDED: Data for updating a line item
 */
export interface LineItemUpdate {
  laborQuote?: import('./laborQuote').LaborQuote;
  name?: string;
  description?: string;
  quantity?: number;
  unitPrice?: number;
  notes?: string;
  type?: 'product' | 'labor' | 'tool' | 'equipment' | 'custom' | 'manual';
}

/**
 * ✅ ADDED: Validation result for line items
 */
export interface LineItemValidation {
  isValid: boolean;
  errors: Record<string, string>;
}

// ============================================================================
// REVISIONS
// ============================================================================

/**
 * View log entry for tracking customer engagement
 */
export interface ViewLog {
  timestamp: string;
  ipAddress?: string;
  userAgent?: string;
  duration?: number; // Seconds spent viewing
}

/**
 * Revision entry for version control
 */
export interface Revision {
  revisionNumber: number;
  date: string;
  changes: string;
  modifiedBy: string;
  previousTotal: number;
  newTotal: number;

  // ✅ ADDED: Enhanced tracking fields
  changeType?: RevisionChangeType;  // For filtering/icons
  modifiedByName?: string;          // Cached name for display
  details?: RevisionDetails;        // Structured change data
}

/**
 * ✅ ADDED: Types of changes that can occur
 */
export type RevisionChangeType =
  | 'line_item_added'
  | 'line_item_updated'
  | 'line_item_deleted'
  | 'discount_changed'
  | 'tax_changed'
  | 'status_changed'
  | 'customer_changed'
  | 'notes_changed'
  | 'created'
  | 'other';

/**
 * ✅ ADDED: Structured details about a revision
 */
export interface RevisionDetails {
  historyChanges?: {
    kind: 'added' | 'removed';
    label: string;
    quantity?: number;
    unitPrice?: number;
    total?: number;
    notes?: string;
  }[];
  deletedItem?: LineItem;
  lineItemId?: string;
  field?: string;
  oldValue?: any;
  newValue?: any;
}

// ============================================================================
// COMMUNICATION
// ============================================================================

/**
 * Communication log entry
 */
export interface Communication {
  id: string;
  date: string;
  content: string;
  createdBy: string;

  // ✅ ADDED: Enhanced communication tracking
  type?: 'email' | 'phone' | 'text' | 'in-person' | 'note';
  createdByName?: string;
}

/**
 * Client comment for estimate feedback
 */
export interface ClientComment {
  id: string;
  date: string;
  text: string;
  authorName: string;
  authorEmail: string;
  isContractor: boolean;        // Distinguish contractor vs client comments
}

/**
 * Change order item for tracking additions during job
 */
export interface ChangeOrderItem {
  id: string;
  dateAdded: string;
  description: string;
  lineItems: LineItem[];
  subtotal: number;
  approved: boolean;
  approvedDate?: string;
  notes?: string;
}

/**
 * Email log entry for tracking email engagement
 */
export interface EmailLog {
  id: string;
  sentDate: string;
  sentTo: string;
  emailType: 'initial_send' | 'reminder' | 'status_update';
  opened: boolean;
  openedDate?: string;
  clickedLink: boolean;
  clickedDate?: string;
}

// ============================================================================
// FILES (PICTURES & DOCUMENTS)
// ============================================================================

/**
 * A picture attached to an estimate (uploaded via ezboss-api / R2 storage).
 */
export interface Picture {
  id: string;
  url: string;
  description: string;
}

/**
 * A document attached to an estimate (uploaded via ezboss-api / R2 storage).
 */
export interface EstimateDocument {
  id: string;
  url: string;
  description: string;
  fileName?: string;
}

// ============================================================================
// PAYMENTS
// ============================================================================

/**
 * Lifecycle of a payment. Contractor-manual entries are always 'approved'
 * immediately (unchanged legacy behavior); client-submitted cash claims and
 * Stripe/PayPal payments start 'pending' and are resolved by contractor
 * review or by the gateway's webhook/capture flow.
 */
export type PaymentStatus = 'pending' | 'approved' | 'rejected';

/**
 * Payment record for an estimate/invoice
 */
export interface PaymentRecord {
  id: string;
  amount: number;
  netReceivedCents?: number;
  refundedCents?: number;
  date: string;
  method: 'Cash' | 'Card' | 'Online' | 'Check' | 'Zelle' | 'Other' | 'Stripe' | 'PayPal';
  notes?: string;
  createdBy: string;
  createdAt: string;
  status: PaymentStatus;
  scheduleEntryId?: string | null;
  stripePaymentIntentId?: string | null;
  paypalOrderId?: string | null;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  /** Photo of the physical check, or a Zelle transfer screenshot, uploaded by the contractor as proof of delivery. */
  proofImageUrl?: string | null;
  /** Server-confirmed lifecycle for a durable Stripe attempt; never inferred from a browser callback. */
  paymentAttemptState?: 'creating' | 'ready' | 'processing' | 'succeeded' | 'canceled' | 'stale' | string | null;
  stripeProviderState?: string | null;
  reservationReleasedAt?: string | null;
}

// ============================================================================
// CLIENT VIEW & GROUPING
// ============================================================================

/**
 * Custom group for organizing line items
 */
export interface EstimateGroup {
  id: string;
  name: string;
  description?: string;
  showPrice: boolean;
}

/**
 * Settings for how the client sees the estimate
 */
export interface ClientViewSettings {
  displayMode: 'list' | 'byType' | 'byGroup';
  showItemPrices: boolean;
  showGroupPrices: boolean;
  showSubtotal: boolean;
  showTax: boolean;
  showTotal: boolean;
  layout?: { itemSpacing?: number; sectionSpacing?: number; textSize?: number; priceWidth?: number };
  presentationOrder?: Record<string, string[]>;
  hiddenLineItems?: string[]; // item ids that are hidden from client view
  /** Which dashboard sections the client may access for this estimate. */
  showEstimateTab?: boolean;
  showPaymentsTab?: boolean;
  showTimelineTab?: boolean;
  showMessagesTab?: boolean;
  showHistoryTab?: boolean;
  /** Include estimate pictures as a separate page in the client estimate/PDF. */
  addImagesToEstimate?: boolean;
}

export type ClientViewTabId = 'estimate' | 'payments' | 'timeline' | 'messages' | 'history';

/** Defaults for new settings and estimates created before tab access existed. */
export const DEFAULT_CLIENT_TAB_ACCESS: Record<ClientViewTabId, boolean> = {
  estimate: true,
  payments: true,
  timeline: true,
  messages: false,
  history: false,
};

export const isClientViewTabVisible = (
  settings: ClientViewSettings | undefined,
  tab: ClientViewTabId
): boolean => {
  if (tab === 'history') return false;
  const fieldByTab: Record<ClientViewTabId, keyof ClientViewSettings> = {
    estimate: 'showEstimateTab',
    payments: 'showPaymentsTab',
    timeline: 'showTimelineTab',
    messages: 'showMessagesTab',
    history: 'showHistoryTab',
  };
  const configured = settings?.[fieldByTab[tab]];
  return typeof configured === 'boolean' ? configured : DEFAULT_CLIENT_TAB_ACCESS[tab];
};


// ============================================================================
// ESTIMATE STATES
// ============================================================================

/**
 * Estimate state - represents the type/stage of the estimate
 */
export type EstimateState = 'draft' | 'estimate' | 'invoice' | 'change-order';

/**
 * Client state - represents the client interaction status
 */
export type ClientState = 'sent' | 'viewed' | 'accepted' | 'denied' | 'on-hold' | 'expired' | null;

// ============================================================================
// ESTIMATE
// ============================================================================

/**
 * Main Estimate interface
 */
export interface Estimate {
  id?: string;
  estimateNumber: string;
  poNumber?: string;
  pointOfSale?: boolean;
  sourceEstimateId?: string | null;
  issuedInvoiceId?: string | null;
  issuedInvoiceNumber?: string | null;
  invoiceNumber?: string | null;
  invoiceIssuedAt?: string | null;
  projectId?: string;
  customerId?: string;
  clientSnapshot?: import("../clients/clients.types").Client | null;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  serviceAddress?: string;
  serviceAddress2?: string;
  serviceCity?: string;
  serviceState?: string;
  serviceZipCode?: string;

  // Type
  type?: 'quick' | 'detailed';

  // Lightweight list search text; full items are loaded with estimate details.
  lineItemSearchText?: string[];

  // Line Items
  lineItems: LineItem[];
  collectionId?: string;

  // Calculations
  subtotal: number;
  discount: number;
  discountAmount?: number;
  groupTotals?: Record<string, number>;
  discountType?: 'percentage' | 'fixed';
  tax: number;
  taxRate: number;
  total: number;

  // Status & Tracking (NEW STRUCTURE)
  estimateState: EstimateState;      // Type: draft, estimate, invoice, change-order
  clientState?: ClientState;          // Client interaction: sent, viewed, accepted, denied, on-hold, expired
  parentEstimateId?: string;          // For change orders - links to parent estimate

  // Legacy status field (DEPRECATED - use estimateState and clientState instead)
  status?: 'draft' | 'estimate' | 'sent' | 'viewed' | 'accepted' | 'rejected' | 'change-order' | 'quote' | 'expired';

  sentDate?: string;
  viewedDate?: string;
  viewCount?: number;
  customerContentVersion?: string;
  customerViews?: { id: number; viewedAt: string; matchesCurrent: boolean | null }[];
  recipientViews?: { recipientEmail: string; viewCount: number }[];
  viewHistory?: ViewLog[];
  acceptedDate?: string;
  rejectedDate?: string;
  deniedDate?: string;                // Replaces rejectedDate
  denialReason?: string;              // Replaces rejectionReason
  onHoldDate?: string;                // New field for on-hold status
  onHoldReason?: string;              // New field for on-hold reason
  rejectionReason?: string;           // DEPRECATED - use denialReason

  // Validity
  validUntil?: string;

  // Payment Schedule
  paymentSchedule?: PaymentSchedule;  // Payment schedule configuration
  /** Legacy form values; new editors persist paymentSchedule. */
  depositType?: 'none' | 'percentage' | 'amount';
  depositValue?: number;
  requestSchedule?: boolean;          // DEPRECATED - use paymentSchedule instead


  // Email Tracking
  emailToken?: string;           // Secure token for client access
  clientViewUrl?: string;        // Full URL for client viewing
  lastEmailSent?: string;        // Timestamp of last email sent
  emailSentCount?: number;       // How many times estimate was emailed
  contractorEmail?: string;      // Contractor email for notifications
  contractorCompany?: string;        // Contractor's company name, for client-view branding
  contractorCompanyAddressComplete?: boolean;
  contractorCompanyAddress?: string; // Contractor's company address, for client-view branding
  contractorCompanyLogo?: string;    // Contractor's company logo URL, for client-view branding
  contractorCompanyPhone?: string;   // Contractor's current business phone, for client-view branding
  contractorCompanyWebsite?: string; // Contractor's current business website, for client-view branding
  contractorCompanyEmail?: string;   // Contractor's current account email, for client-view branding
  contractorCompanyLicenses?: { type: string; number: string }[]; // Contractor's current license list, for client-view branding

  // Client Interaction
  clientComments?: ClientComment[];
  clientApprovalStatus?: 'pending' | 'approved' | 'rejected';
  clientApprovalDate?: string;
  clientApprovalBy?: string;     // Client name/email who approved

  // Change Tracking
  changeOrders?: string[]; // IDs of change orders
  changeOrderAdditions?: ChangeOrderItem[];
  changeOrderTotal?: number;
  currentRevision?: number;
  collectionHold?: boolean;
  approvedRevision?: number;
  revisionsHistory?: Revision[];

  // Communication
  communications?: Communication[];

  // Payments
  payments?: PaymentRecord[];

  // Metadata
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  archivedAt?: string; // Set when the document is archived; the API rejects edits
  lastOpenedAt?: string; // Last opened by the owner account, across devices
  createdDate?: string; // YYYY-MM-DD format
  projectDescription?: string;
  notes?: string;

  // Linked work order
  jobCompletedAt?: string | null;
  workOrderId?: string | null;

  // Purchase Orders
  purchaseOrderIds?: string[];  // IDs of generated purchase orders

  // Account Selection
  accountId?: string;           // Optional link to bank account

  // Client View & Grouping
  groups?: EstimateGroup[];
  clientViewSettings?: ClientViewSettings;

  // Files
  pictures?: Picture[];
  documents?: EstimateDocument[];
}

// ============================================================================
// HELPER TYPES
// ============================================================================

/**
 * Data for creating a new estimate (without auto-generated fields)
 */
export interface EstimateData extends Omit<Estimate, 'id' | 'createdAt' | 'updatedAt' | 'estimateNumber'> {
  // status is already defined in Estimate, no override needed
}

/**
 * Estimate with guaranteed ID field
 */
export interface EstimateWithId extends Estimate {
  id: string;
}

/**
 * Standard response wrapper for service functions
 */
export interface EstimateResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * ✅ ADDED: Calculated totals structure
 */
export interface EstimateCalculations {
  subtotal: number;
  discountAmount: number;
  tax: number;
  total: number;
}
