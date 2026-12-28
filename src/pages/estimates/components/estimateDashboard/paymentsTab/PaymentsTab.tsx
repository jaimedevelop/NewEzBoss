import { useUndoDeletion } from '../../../../../mainComponents/ui/useUndoDeletion';
import { CurrencyInput } from '../../../../../mainComponents/forms/CurrencyInput';
import PaymentRecoveryPanel from "./PaymentRecoveryPanel";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DollarSign,
  Calendar,
  Plus,
  X,
  Trash2,
  Pencil,
  Smartphone,
  CreditCard,
  Wallet,
  Banknote,
  List,
  Clock,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Mail,
  Camera,
  ImageIcon
} from 'lucide-react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { type Estimate, type PaymentRecord } from '../../../../../services/estimates/estimates.types';
import {
  addPayment,
  updatePayment,
  deletePayment,
  reviewPayment,
  uploadPaymentProofImage
} from '../../../../../services/estimates';
import { fetchPaymentProofImage } from '../../../../../services/estimates/estimates.files';
import { useAuthContext } from '../../../../../contexts/AuthContext';
import type { ClientUser } from '../../../../../services/clients/client.auth';
import { createStripeIntent, submitCashClaim, submitManualClaim } from '../../../../../services/estimates/estimates.clientPayments';
import { createPublicStripeIntent, submitPublicCashClaim, submitPublicManualClaim } from '../../../../../services/estimates/estimates.publicPayments';
import {
  getEntryAmount,
  getEntryPaidAmount,
  getEntryPendingAmount,
  getEntryPendingCashAmount,
  getEntryPendingGatewayAmount,
  isActiveGatewayAttempt,
  getUnassignedPayments,
  getOverallBalance,
  getReservedPaymentAmount,
  getRecordableBalance
} from '../../../../../services/estimates/paymentSchedule.utils';
import { formatPaymentDate as formatDate, isValidPaymentDate, localPaymentDate } from '../../../../../services/estimates/paymentDates';
import type { PaymentScheduleEntry } from '../../../../../services/estimates/PaymentScheduleModal.types';

interface PaymentsTabProps {
  estimate: Estimate;
  onUpdate: () => void;
  /** Presence implies this is being rendered inside the client portal, not the contractor dashboard. */
  clientUser?: ClientUser | null;
  /** Unauthenticated public share-link view: show milestone balances but no pay/claim actions, unless publicToken is also set. */
  publicReadOnly?: boolean;
  /** Guest estimate's emailToken — when set alongside publicReadOnly, enables no-login payment actions via the public token endpoints. */
  publicToken?: string;
}

const stripePublishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string | undefined;
const stripePromise = stripePublishableKey ? loadStripe(stripePublishableKey) : null;

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);

// ============================================================
// Status badge — shared by contractor ledger rows
// ============================================================

const StatusBadge: React.FC<{ status: PaymentRecord['status'] }> = ({ status }) => {
  const config: Record<PaymentRecord['status'], { label: string; className: string; icon: React.ReactNode }> = {
    pending: { label: 'Pending', className: 'bg-amber-100 text-amber-800', icon: <Clock className="w-3.5 h-3.5" /> },
    approved: { label: 'Approved', className: 'bg-green-100 text-green-800', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
    rejected: { label: 'Rejected', className: 'bg-gray-100 text-gray-500', icon: <XCircle className="w-3.5 h-3.5" /> },
  };
  const c = config[status];
  return (
    <span className={`flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-full ${c.className}`}>
      {c.icon}
      {c.label}
    </span>
  );
};

const getPaymentMethodIcon = (method: string) => {
  switch (method) {
    case 'Cash': return <Banknote className="w-4 h-4" />;
    case 'Card': return <CreditCard className="w-4 h-4" />;
    case 'Stripe': return <CreditCard className="w-4 h-4" />;
    case 'Online': return <Smartphone className="w-4 h-4" />;
    case 'PayPal': return <Smartphone className="w-4 h-4" />;
    case 'Check': return <Wallet className="w-4 h-4" />;
    case 'Zelle': return <Mail className="w-4 h-4" />;
    default: return <List className="w-4 h-4" />;
  }
};

const getPaymentMethodBadge = (method: string) => {
  const methodColors: Record<string, string> = {
    Cash: 'bg-green-100 text-green-800',
    Check: 'bg-blue-100 text-blue-800',
    Zelle: 'bg-violet-100 text-violet-800',
    Card: 'bg-purple-100 text-purple-800',
    Stripe: 'bg-purple-100 text-purple-800',
    Online: 'bg-indigo-100 text-indigo-800',
    PayPal: 'bg-indigo-100 text-indigo-800',
    Other: 'bg-gray-100 text-gray-800',
  };
  const color = methodColors[method] || methodColors.Other;
  return (
    <span className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full ${color}`}>
      {getPaymentMethodIcon(method)}
      {method}
    </span>
  );
};

// ============================================================
// Client view — one payable "milestone" (schedule entry, or the whole
// balance when there's no schedule)
// ============================================================

interface Milestone {
  key: string;
  scheduleEntryId?: string;
  label: string;
  dueDate?: string;
  amount: number;
  paid: number;
  pending: number;
  pendingCash: number;
  pendingGateway: number;
  gatewayPayment?: PaymentRecord;
  /** Most recent Check/Zelle payment record tied to this milestone, if any — drives the "Check mode"/"Zelle mode" status card. */
  manualPayment?: PaymentRecord;
}

const CHECK_INSTRUCTIONS: Record<'mailed' | 'inPerson', string> = {
  mailed: "I've mailed the check to the contractor",
  inPerson: "I've given the check to the contractor",
};

type CheckoutState = 'awaiting_payment_method' | 'action_required' | 'processing' | 'paid' | 'failed' | 'canceled' | 'refunded';

const StripePaymentForm: React.FC<{ onConfirmed: (state: CheckoutState) => void; onCancel: () => void }> = ({ onConfirmed, onCancel }) => {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (!stripe || !elements) return;
    setSubmitting(true);
    setError('');
    try {
      const { error: confirmError, paymentIntent } = await stripe.confirmPayment({ elements, redirect: 'if_required' });
      if (confirmError) {
        setError(confirmError.message || 'Payment failed');
        return;
      }
      // A browser confirmation is never settlement. Stripe's webhook updates
      // the ledger; this only changes the client into a waiting state.
      if (paymentIntent?.status === 'requires_action') {
        onConfirmed('action_required');
      } else if (paymentIntent?.status === 'canceled') {
        onConfirmed('canceled');
      } else {
        onConfirmed('processing');
      }
    } catch (err: any) {
      setError(err?.message || 'Payment confirmation failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <PaymentElement />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button onClick={onCancel} className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 rounded-lg" disabled={submitting}>
          Cancel
        </button>
        <button
          onClick={handleSubmit}
          disabled={submitting || !stripe}
          className="px-4 py-1.5 text-sm font-semibold bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-50"
        >
          {submitting ? 'Processing…' : 'Pay Now'}
        </button>
      </div>
    </div>
  );
};

const MilestoneCard: React.FC<{
  milestone: Milestone;
  estimateId: string;
  onUpdate: () => void;
  readOnly?: boolean;
  /** Guest emailToken — when set, payment actions go through the no-login public endpoints instead of the client-portal JWT ones. */
  publicToken?: string;
}> = ({ milestone, estimateId, onUpdate, readOnly = false, publicToken }) => {
  const remaining = milestone.amount - milestone.paid;
  const noPaymentRequired = milestone.amount === 0;
  const isPaid = !noPaymentRequired && remaining <= 0;
  const [activeAction, setActiveAction] = useState<'none' | 'stripe' | 'cash' | 'manual'>('none');
  const [stripeClientSecret, setStripeClientSecret] = useState<string | null>(null);
  const [checkoutState, setCheckoutState] = useState<CheckoutState>('awaiting_payment_method');
  const [cashAmount, setCashAmount] = useState(remaining > 0 ? remaining.toFixed(2) : '');
  const [cashNotes, setCashNotes] = useState('');
  const [manualMethod, setManualMethod] = useState<'Check' | 'Zelle'>('Check');
  const [manualAmount, setManualAmount] = useState(remaining > 0 ? remaining.toFixed(2) : '');
  const [checkDelivery, setCheckDelivery] = useState<'mailed' | 'inPerson'>('inPerson');
  const [manualConfirmed, setManualConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const gatewayIsProcessing = milestone.gatewayPayment?.paymentAttemptState === 'processing'
    || milestone.gatewayPayment?.stripeProviderState === 'processing'
    || checkoutState === 'processing';

  const pollForServerSettlement = async () => {
    // Webhooks can lag the initial refresh. This is bounded and only displays
    // server-confirmed state; a browser callback never credits the ledger.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 2000));
      await Promise.resolve(onUpdate());
    }
  };

  const submitManual = async () => {
    const amount = parseFloat(manualAmount);
    if (isNaN(amount) || amount <= 0) {
      setError('Enter a valid amount');
      return;
    }
    if (!manualConfirmed) {
      setError(manualMethod === 'Check' ? 'Confirm that you’ve sent the check' : 'Confirm that you’ve sent the Zelle transfer');
      return;
    }
    setSubmitting(true);
    setError('');
    const notes = manualMethod === 'Check' ? CHECK_INSTRUCTIONS[checkDelivery] : 'Sent via Zelle';
    try {
      if (publicToken) {
        await submitPublicManualClaim(publicToken, { amount, method: manualMethod, scheduleEntryId: milestone.scheduleEntryId, notes });
      } else {
        await submitManualClaim(estimateId, { amount, method: manualMethod, scheduleEntryId: milestone.scheduleEntryId, notes });
      }
      setActiveAction('none');
      setManualConfirmed(false);
      onUpdate();
    } catch (err: any) {
      setError(err?.message || 'Could not submit claim');
    } finally {
      setSubmitting(false);
    }
  };

  const startStripe = async () => {
    setError('');
    setSubmitting(true);
    try {
      const { clientSecret } = publicToken
        ? await createPublicStripeIntent(publicToken, { scheduleEntryId: milestone.scheduleEntryId })
        : await createStripeIntent(estimateId, { scheduleEntryId: milestone.scheduleEntryId });
      setStripeClientSecret(clientSecret);
      setCheckoutState('awaiting_payment_method');
      setActiveAction('stripe');
    } catch (err: any) {
      setError(err?.message || 'Could not start card payment');
    } finally {
      setSubmitting(false);
    }
  };

  const submitCash = async () => {
    const amount = parseFloat(cashAmount);
    if (isNaN(amount) || amount <= 0) {
      setError('Enter a valid amount');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      if (publicToken) {
        await submitPublicCashClaim(publicToken, { amount, scheduleEntryId: milestone.scheduleEntryId, notes: cashNotes.trim() || undefined });
      } else {
        await submitCashClaim(estimateId, { amount, scheduleEntryId: milestone.scheduleEntryId, notes: cashNotes.trim() || undefined });
      }
      setActiveAction('none');
      onUpdate();
    } catch (err: any) {
      setError(err?.message || 'Could not submit cash claim');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border border-gray-200 rounded-xl p-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h3 className="font-semibold text-gray-900">{milestone.label}</h3>
          {milestone.dueDate && (
            <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
              <Calendar className="w-3.5 h-3.5" /> Due {formatDate(milestone.dueDate)}
            </p>
          )}
        </div>
        <div className="text-right">
          <p className="text-xl font-bold text-gray-900">{formatCurrency(milestone.amount)}</p>
          {milestone.paid > 0 && (
            <p className="text-xs text-green-600 font-medium">{formatCurrency(milestone.paid)} paid</p>
          )}
        </div>
      </div>

      {milestone.manualPayment && (milestone.manualPayment.status === 'pending' || milestone.manualPayment.status === 'approved') && (
        <div className="mt-4 border border-gray-200 rounded-lg p-4 bg-gray-50">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
            {milestone.manualPayment.method === 'Check' ? <Wallet className="w-4 h-4" /> : <Mail className="w-4 h-4" />}
            {milestone.manualPayment.method} mode
            {milestone.manualPayment.status === 'approved' ? (
              <span className="flex items-center gap-1 text-green-700"><CheckCircle2 className="w-3.5 h-3.5" /> Received</span>
            ) : (
              <span className="flex items-center gap-1 text-amber-700"><Clock className="w-3.5 h-3.5" /> Awaiting contractor confirmation</span>
            )}
          </div>
          {milestone.manualPayment.status === 'approved' && (
            <p className="mt-2 text-xs text-gray-500">Your contractor has confirmed this payment was received.</p>
          )}
        </div>
      )}

      {noPaymentRequired ? (
        <div role="status" className="mt-4 flex items-center gap-2 text-sm text-gray-600 bg-gray-50 px-3 py-2 rounded-lg">
          <DollarSign className="w-4 h-4" /> No payment required
        </div>
      ) : isPaid ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-green-700 bg-green-50 px-3 py-2 rounded-lg">
          <CheckCircle2 className="w-4 h-4" /> Paid in full
        </div>
      ) : gatewayIsProcessing ? (
        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-2 text-sm text-blue-700 bg-blue-50 px-3 py-2 rounded-lg">
            <Clock className="w-4 h-4" /> Payment is processing. We’ll update this page once Stripe confirms it.
          </div>
        </div>
      ) : milestone.pendingCash > 0 && !milestone.manualPayment ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-amber-700 bg-amber-50 px-3 py-2 rounded-lg">
          <Clock className="w-4 h-4" /> {formatCurrency(milestone.pendingCash)} pending contractor approval
        </div>
      ) : readOnly && !publicToken ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-gray-500 bg-gray-50 px-3 py-2 rounded-lg">
          {formatCurrency(remaining)} remaining — log in to your client portal to pay
        </div>
      ) : (
        <div className="mt-4">
          {checkoutState === 'action_required' && (
            <p className="mb-2 text-sm text-amber-700">Your payment needs another authentication step. Resume the card payment below.</p>
          )}
          {checkoutState === 'canceled' && (
            <p className="mb-2 text-sm text-gray-600">This payment attempt was canceled. You can start a new card payment.</p>
          )}
          {activeAction === 'none' && (
            <div className="flex flex-wrap gap-2">
              {stripePublishableKey ? (
                <button
                  onClick={startStripe}
                  disabled={submitting}
                  className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-50"
                >
                  <CreditCard className="w-4 h-4" /> Pay with Card
                </button>
              ) : (
                <span className="flex items-center gap-1.5 px-3 py-2 text-sm text-gray-400 bg-gray-100 rounded-lg cursor-not-allowed">
                  <CreditCard className="w-4 h-4" /> Card payments not yet available
                </span>
              )}
              <button
                onClick={() => setActiveAction('cash')}
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
              >
                <Banknote className="w-4 h-4" /> I Paid Cash
              </button>
              <button
                onClick={() => { setManualMethod('Check'); setActiveAction('manual'); }}
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
              >
                <Wallet className="w-4 h-4" /> Pay by Check
              </button>
              <button
                onClick={() => { setManualMethod('Zelle'); setActiveAction('manual'); }}
                className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
              >
                <Mail className="w-4 h-4" /> Pay by Zelle
              </button>
            </div>
          )}

          {activeAction === 'stripe' && stripeClientSecret && stripePromise && (
            <div className="mt-3 p-4 bg-gray-50 border border-gray-200 rounded-lg">
              <button
                onClick={() => { setActiveAction('none'); setStripeClientSecret(null); }}
                className="mb-3 text-xs font-medium text-gray-500 hover:text-gray-700"
              >
                ← Choose a different payment method
              </button>
              <Elements stripe={stripePromise} options={{ clientSecret: stripeClientSecret }}>
                <StripePaymentForm
                  onConfirmed={(state) => {
                    setActiveAction('none');
                    setStripeClientSecret(null);
                    setCheckoutState(state);
                    void pollForServerSettlement();
                  }}
                  onCancel={() => {
                    setActiveAction('none');
                    setStripeClientSecret(null);
                  }}
                />
              </Elements>
            </div>
          )}

          {activeAction === 'cash' && (
            <div className="mt-3 p-4 bg-gray-50 border border-gray-200 rounded-lg space-y-3">
              <button
                onClick={() => setActiveAction('none')}
                className="text-xs font-medium text-gray-500 hover:text-gray-700"
              >
                ← Choose a different payment method
              </button>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Amount Paid</label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-gray-400">$</span>
                  <CurrencyInput
                    type="number"
                    value={cashAmount}
                    onChange={(e) => setCashAmount(e.target.value)}
                    className="w-full pl-7 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Notes (Optional)</label>
                <textarea
                  value={cashNotes}
                  onChange={(e) => setCashNotes(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500"
                  placeholder="e.g., Paid in person on-site"
                />
              </div>
              <p className="text-xs text-gray-500">
                Your contractor will need to confirm this payment before it's reflected in your balance.
              </p>
              <div className="flex justify-end gap-2">
                <button onClick={() => setActiveAction('none')} className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
                  Cancel
                </button>
                <button
                  onClick={submitCash}
                  disabled={submitting}
                  className="px-4 py-1.5 text-sm font-semibold bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-50"
                >
                  {submitting ? 'Submitting…' : 'Submit'}
                </button>
              </div>
            </div>
          )}

          {activeAction === 'manual' && (
            <div className="mt-3 p-4 bg-gray-50 border border-gray-200 rounded-lg space-y-3">
              <button
                onClick={() => { setActiveAction('none'); setManualConfirmed(false); }}
                className="text-xs font-medium text-gray-500 hover:text-gray-700"
              >
                ← Choose a different payment method
              </button>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Amount</label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-gray-400">$</span>
                  <CurrencyInput
                    type="number"
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    className="w-full pl-7 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500"
                  />
                </div>
              </div>

              {manualMethod === 'Check' ? (
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">How are you sending the check?</label>
                  <div className="flex gap-3">
                    <label className="flex items-center gap-1.5 text-sm text-gray-700">
                      <input type="radio" checked={checkDelivery === 'inPerson'} onChange={() => setCheckDelivery('inPerson')} />
                      In person
                    </label>
                    <label className="flex items-center gap-1.5 text-sm text-gray-700">
                      <input type="radio" checked={checkDelivery === 'mailed'} onChange={() => setCheckDelivery('mailed')} />
                      By mail
                    </label>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-gray-500">Send the Zelle transfer to your contractor, then confirm below.</p>
              )}

              <label className="flex items-start gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={manualConfirmed}
                  onChange={(e) => setManualConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                {manualMethod === 'Check' ? CHECK_INSTRUCTIONS[checkDelivery] : "I've sent the Zelle transfer to the contractor"}
              </label>

              <p className="text-xs text-gray-500">
                Your contractor will confirm receipt and may attach a photo as proof once it arrives.
              </p>

              <div className="flex justify-end gap-2">
                <button onClick={() => { setActiveAction('none'); setManualConfirmed(false); }} className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">
                  Cancel
                </button>
                <button
                  onClick={submitManual}
                  disabled={submitting}
                  className="px-4 py-1.5 text-sm font-semibold bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-50"
                >
                  {submitting ? 'Submitting…' : 'Confirm'}
                </button>
              </div>
            </div>
          )}

          {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
        </div>
      )}
    </div>
  );
};

// ============================================================
// Client view — lists milestones (or a single full-balance card)
// ============================================================

const ClientPaymentsView: React.FC<{ estimate: Estimate; onUpdate: () => void; readOnly?: boolean; publicToken?: string }> = ({ estimate, onUpdate, readOnly = false, publicToken }) => {
  const payments = estimate.payments || [];
  const schedule = estimate.paymentSchedule;
  const today = new Date();
  const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const scheduleExpired = Boolean(schedule && estimate.validUntil && estimate.validUntil.slice(0, 10) < localDate);
  const estimateId = estimate.id!;

  const findManualPayment = (scheduleEntryId?: string) =>
    [...payments]
      .filter((p) => (p.method === 'Check' || p.method === 'Zelle') && (p.scheduleEntryId ?? undefined) === scheduleEntryId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

  const milestones: Milestone[] = useMemo(() => {
    if (schedule?.entries?.length) {
      return schedule.entries.map((entry: PaymentScheduleEntry) => ({
        key: entry.id,
        scheduleEntryId: entry.id,
        label: entry.description,
        dueDate: entry.dueDate,
        amount: getEntryAmount(entry, schedule, estimate.total),
        paid: getEntryPaidAmount(entry, payments),
        pending: getEntryPendingAmount(entry, payments),
        pendingCash: getEntryPendingCashAmount(entry, payments),
        pendingGateway: getEntryPendingGatewayAmount(entry, payments),
        gatewayPayment: [...payments].filter((p) => p.scheduleEntryId === entry.id && isActiveGatewayAttempt(p)).slice(-1)[0],
        manualPayment: findManualPayment(entry.id),
      }));
    }
    const balance = getOverallBalance(estimate.total, payments);
    const pendingPayments = payments.filter((p) => p.status === 'pending');
    return [
      {
        key: 'full-balance',
        label: 'Full Balance',
        amount: estimate.total,
        paid: estimate.total - balance,
        pending: pendingPayments.reduce((sum, p) => sum + p.amount, 0),
        pendingCash: pendingPayments.filter((p) => !p.stripePaymentIntentId && !p.paypalOrderId).reduce((sum, p) => sum + p.amount, 0),
        pendingGateway: pendingPayments.filter(isActiveGatewayAttempt).reduce((sum, p) => sum + p.amount, 0),
        gatewayPayment: pendingPayments.filter(isActiveGatewayAttempt).slice(-1)[0],
        manualPayment: findManualPayment(undefined),
      },
    ];
  }, [estimate, schedule, payments]);

  const unassigned = getUnassignedPayments(payments, schedule);
  const totalRemaining = getOverallBalance(estimate.total, payments);
  const noPaymentRequired = estimate.total === 0 && milestones.every((milestone) => milestone.amount === 0);

  return (
    <div className="space-y-4">
      {scheduleExpired && <p role="status" className="text-sm text-gray-600">This payment schedule expired with the document. Contact your contractor for updated terms.</p>}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Payments</h2>
          <p className="text-sm text-gray-500">
            {noPaymentRequired ? 'No payment required. The current estimate total is $0.' : schedule?.entries?.length ? 'Pay each milestone as it comes due.' : 'Pay your remaining balance.'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-gray-500">Balance Due</p>
          <p className={`text-xl font-bold ${noPaymentRequired ? 'text-gray-600' : totalRemaining > 0 ? 'text-orange-600' : 'text-green-600'}`}>
            {formatCurrency(Math.max(totalRemaining, 0))}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {milestones.map((m) => (
          <MilestoneCard key={m.key} milestone={m} estimateId={estimateId} onUpdate={onUpdate} readOnly={readOnly || scheduleExpired} publicToken={scheduleExpired ? undefined : publicToken} />
        ))}
      </div>

      {unassigned.length > 0 && (
        <div className="mt-6 pt-4 border-t border-gray-200">
          <h3 className="text-sm font-semibold text-gray-700 mb-2">Other Payments</h3>
          <div className="space-y-2">
            {unassigned.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-sm border border-gray-100 rounded-lg p-3">
                <div className="flex items-center gap-2">
                  {getPaymentMethodBadge(p.method)}
                  <span className="text-gray-500">{formatDate(p.date.slice(0, 10))}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{formatCurrency(p.amount)}</span>
                  <StatusBadge status={p.status} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// Contractor view — existing ledger + pending-approval section
// ============================================================

const PaymentProofPreview: React.FC<{ path: string; alt: string }> = ({ path, alt }) => {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    fetchPaymentProofImage(path, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);

  if (failed) return <p className="mb-2 text-xs text-red-600">Could not load the payment photo.</p>;
  return src ? <img src={src} alt={alt} className="max-h-40 rounded-lg border border-gray-200 object-contain mb-2" /> : null;
};

/** Lets the contractor take/upload a photo of a check (or a Zelle screenshot) as proof of delivery for a manual payment. */
const ProofImageUpload: React.FC<{
  estimateId: string;
  payment: PaymentRecord;
  onUpdate: () => void;
}> = ({ estimateId, payment, onUpdate }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      await uploadPaymentProofImage(estimateId, payment.id, file);
      onUpdate();
    } catch (err: any) {
      setError(err?.message || 'Failed to upload photo');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="mt-2">
      {payment.proofImageUrl && (
        <PaymentProofPreview
          key={payment.proofImageUrl}
          path={payment.proofImageUrl}
          alt={`Photo of the ${payment.method.toLowerCase()} received`}
        />
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 disabled:opacity-50"
      >
        {payment.proofImageUrl ? <ImageIcon className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
        {uploading ? 'Uploading…' : payment.proofImageUrl ? 'Replace photo' : `Upload photo of ${payment.method.toLowerCase()}`}
      </button>
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
};

const ADD_PAYMENT_METHODS: { value: PaymentRecord['method']; label: string; icon: React.ReactNode }[] = [
  { value: 'Cash', label: 'Cash', icon: <Banknote className="w-4 h-4" /> },
  { value: 'Check', label: 'Check', icon: <Wallet className="w-4 h-4" /> },
  { value: 'Zelle', label: 'Zelle', icon: <Mail className="w-4 h-4" /> },
];

/**
 * Contractor-side view of the same schedule the client sees when paying.
 * Keeping the amounts and statuses here derived from paymentSchedule prevents
 * the payment ledger from becoming a second, disconnected schedule.
 */
const ContractorPaymentSchedule: React.FC<{ estimate: Estimate }> = ({ estimate }) => {
  const schedule = estimate.paymentSchedule;
  const payments = estimate.payments || [];

  if (!schedule?.entries?.length) return null;

  return (
    <section className="mb-8 rounded-xl border border-orange-200 bg-orange-50/40 p-4">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="font-semibold text-gray-900">Payment Schedule</h3>
          <p className="text-sm text-gray-500">
            {schedule.mode === 'percentage' ? 'Percentage-based schedule' : 'Dollar amount schedule'} · {schedule.entries.length} payment{schedule.entries.length === 1 ? '' : 's'}
          </p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-orange-700 border border-orange-200">
          {schedule.mode === 'percentage' ? 'Percentages' : 'Amounts'}
        </span>
      </div>

      <div className="space-y-3">
        {schedule.entries.map((entry) => {
          const scheduled = getEntryAmount(entry, schedule, estimate.total);
          const paid = getEntryPaidAmount(entry, payments);
          const pending = getEntryPendingAmount(entry, payments);
          const remaining = Math.max(scheduled - paid, 0);
          const progress = scheduled > 0 ? Math.min((paid / scheduled) * 100, 100) : 0;

          return (
            <div key={entry.id} className="rounded-lg border border-gray-200 bg-white p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium text-gray-900">{entry.description}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {schedule.mode === 'percentage' ? `${entry.value}% of estimate` : 'Fixed amount'}
                    {entry.dueDate ? ` · Due ${formatDate(entry.dueDate)}` : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-gray-900">{formatCurrency(scheduled)}</p>
                  <p className={`text-xs font-medium ${scheduled === 0 ? 'text-gray-600' : remaining <= 0 ? 'text-green-600' : 'text-orange-600'}`}>
                    {scheduled === 0 ? 'No payment required' : remaining <= 0 ? 'Paid in full' : `${formatCurrency(remaining)} remaining`}
                  </p>
                </div>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100">
                <div className="h-full rounded-full bg-orange-500 transition-all" style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-1.5 flex justify-between text-xs text-gray-500">
                <span>{formatCurrency(paid)} received</span>
                {pending > 0 && <span>{formatCurrency(pending)} pending approval</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

const ContractorPaymentsView: React.FC<{ estimate: Estimate; onUpdate: () => void }> = ({ estimate, onUpdate }) => {
  const { currentUser, userProfile, canPerform, accountKind } = useAuthContext();
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingPayment, setEditingPayment] = useState<PaymentRecord | null>(null);
  const addFormRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showAddForm) {
      addFormRef.current?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        block: 'nearest',
      });
    }
  }, [showAddForm]);
  const [showMethodMenu, setShowMethodMenu] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const errorRef = useRef<HTMLDivElement>(null);
  const mutationInFlight = useRef(false);
  const deletion = useUndoDeletion();
  const deletedPaymentIds = useRef(new Set<string>());
  const pendingDeletions = useRef(new Set<string>());
  const [deletingCount, setDeletingCount] = useState(0);
  const [payments, setPayments] = useState<PaymentRecord[]>(estimate.payments || []);

  useEffect(() => {
    setPayments((estimate.payments || []).filter((payment) => !deletedPaymentIds.current.has(payment.id)));
  }, [estimate.payments]);

  useEffect(() => {
    if (!error) return;
    errorRef.current?.focus({ preventScroll: true });
    errorRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    });
  }, [error]);

  const [amount, setAmount] = useState<string>('');
  const [date, setDate] = useState<string>(() => localPaymentDate());
  const [method, setMethod] = useState<PaymentRecord['method']>('Cash');
  const [notes, setNotes] = useState('');
  const [scheduleEntryId, setScheduleEntryId] = useState('');

  const pendingCashClaims = payments.filter((p) => p.status === 'pending' && !p.stripePaymentIntentId && !p.paypalOrderId);
  const totalPaid = payments.filter((p) => p.status === 'approved').reduce((sum, p) => sum + p.amount, 0);
  const currentBalance = estimate.total - totalPaid;
  const reservedAmount = getReservedPaymentAmount(payments);
  const remainingBalance = getRecordableBalance(estimate.total, payments.filter(p => p.id !== editingPayment?.id));
  const invoiceSent = !!(estimate.sentDate || estimate.clientState === 'sent' || estimate.status === 'sent');
  const noPaymentRequired = estimate.total === 0 && (!estimate.paymentSchedule?.entries?.length || estimate.paymentSchedule.entries.every((entry) => getEntryAmount(entry, estimate.paymentSchedule!, estimate.total) === 0));
  const paymentProgress = estimate.total > 0 ? Math.min((totalPaid / estimate.total) * 100, 100) : 0;
  const awaitingFirstPayment = !noPaymentRequired && invoiceSent && payments.length === 0;

  const handleAddPayment = async () => {
    if (mutationInFlight.current || pendingDeletions.current.size > 0) return;
    const normalizedAmount = amount.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(normalizedAmount)) {
      setError('Please enter a payment amount using no more than two decimal places');
      return;
    }
    const paymentAmount = Number(normalizedAmount);
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      setError('Please enter a valid amount greater than 0');
      return;
    }
    if (remainingBalance <= 0) {
      setError(reservedAmount > 0
        ? `${formatCurrency(reservedAmount)} is reserved by online payments. Resolve or cancel those attempts before recording another payment.`
        : 'This estimate has no remaining balance to record');
      return;
    }
    if (paymentAmount > remainingBalance) {
      setError(`Payment amount cannot exceed the available balance of ${formatCurrency(remainingBalance)}.${reservedAmount > 0 ? ` ${formatCurrency(reservedAmount)} is reserved by online payments.` : ''}`);
      return;
    }
    if (!isValidPaymentDate(date)) {
      setError('Please enter a valid payment date');
      return;
    }
    const selectedScheduleEntry = scheduleEntryId
      ? estimate.paymentSchedule?.entries.find((entry) => entry.id === scheduleEntryId)
      : undefined;
    if (scheduleEntryId && !selectedScheduleEntry) {
      setError('The selected scheduled payment is no longer available');
      return;
    }
    const parsedScheduleEntryId = selectedScheduleEntry ? Number(selectedScheduleEntry.id) : undefined;
    if (selectedScheduleEntry && !Number.isSafeInteger(parsedScheduleEntryId)) {
      setError('The selected scheduled payment is invalid');
      return;
    }
    if (selectedScheduleEntry && estimate.paymentSchedule) {
      const scheduleRemaining = Math.round((
        getEntryAmount(selectedScheduleEntry, estimate.paymentSchedule, estimate.total)
        - getEntryPaidAmount(selectedScheduleEntry, payments.filter(p => p.id !== editingPayment?.id))
        - getReservedPaymentAmount(payments.filter(p => p.scheduleEntryId === selectedScheduleEntry.id))
      ) * 100) / 100;
      if (scheduleRemaining <= 0) {
        setError('The selected scheduled payment is already paid or reserved');
        return;
      }
      if (paymentAmount > scheduleRemaining) {
        setError(`Payment amount cannot exceed the selected scheduled payment balance of ${formatCurrency(scheduleRemaining)}`);
        return;
      }
    }
    if (!estimate.id) return;
    if (!currentUser) {
      setError('You must be logged in to record payments');
      return;
    }

    mutationInFlight.current = true;
    setIsSubmitting(true);
    setError('');
    if (editingPayment) {
      const previousPayment = editingPayment;
      const optimisticPayment: PaymentRecord = {
        ...previousPayment,
        amount: paymentAmount,
        date,
        method,
        notes: notes.trim(),
        scheduleEntryId: selectedScheduleEntry?.id ?? null,
      };
      setPayments((current) => current.map((payment) => payment.id === previousPayment.id ? optimisticPayment : payment));
      setShowAddForm(false);
      // The balance should use the updated ledger while the edit saves.
      setEditingPayment(null);
      try {
        const saved = await updatePayment(estimate.id, previousPayment.id, {
          amount: paymentAmount, date, method, notes: notes.trim(), scheduleEntryId: parsedScheduleEntryId,
        });
        setPayments((current) => current.map((payment) => payment.id === previousPayment.id
          ? { ...saved, id: String(saved.id), amount: Number(saved.amount), scheduleEntryId: saved.scheduleEntryId == null ? null : String(saved.scheduleEntryId) }
          : payment));
      } catch (err) {
        console.error('Error editing payment:', err);
        setPayments((current) => current.map((payment) => payment.id === previousPayment.id ? previousPayment : payment));
        setEditingPayment(previousPayment);
        setShowAddForm(true);
        setError('Could not save the payment changes. The previous payment was restored. Please retry saving the payment.');
        mutationInFlight.current = false;
        setIsSubmitting(false);
        return;
      }
      setAmount('');
      setNotes('');
      setScheduleEntryId('');
      try {
        await onUpdate();
      } catch (err) {
        console.error('Error refreshing payments:', err);
        setError('Payment saved, but the latest records could not be loaded. Please retry refreshing the page.');
      } finally {
        mutationInFlight.current = false;
        setIsSubmitting(false);
      }
      return;
    }
    const previousPayments = payments;
    const userName = [userProfile?.firstName, userProfile?.lastName].filter(Boolean).join(' ') || currentUser.email || 'Unknown User';
    const optimisticPayment: PaymentRecord = {
      id: `local-${crypto.randomUUID()}`,
      amount: paymentAmount,
      date,
      method,
      notes: notes.trim(),
      createdBy: userName,
      createdAt: new Date().toISOString(),
      status: 'approved',
      scheduleEntryId: selectedScheduleEntry?.id,
    };
    setPayments([...payments, optimisticPayment]);
    setShowAddForm(false);
    try {
      const savedPayment = await addPayment(estimate.id, {
        ...optimisticPayment,
        scheduleEntryId: parsedScheduleEntryId,
      } as any);
      setPayments((current) => current.map((payment) => payment.id === optimisticPayment.id
        ? { ...savedPayment, id: String(savedPayment.id), amount: Number(savedPayment.amount), scheduleEntryId: savedPayment.scheduleEntryId == null ? null : String(savedPayment.scheduleEntryId) }
        : payment));
    } catch (err) {
      console.error('Error adding payment:', err);
      setPayments(previousPayments);
      setShowAddForm(true);
      setError(err instanceof Error
        ? `Could not record the payment: ${err.message}. Your changes were restored.`
        : 'Could not record the payment. Your changes were restored. Please retry recording the payment.');
      mutationInFlight.current = false;
      setIsSubmitting(false);
      return;
    }
    setAmount('');
    setNotes('');
    setScheduleEntryId('');
    try {
      await onUpdate();
    } catch (err) {
      console.error('Error refreshing payments:', err);
      setError('Payment saved, but the latest records could not be loaded. Please retry refreshing the page.');
    } finally {
      mutationInFlight.current = false;
      setIsSubmitting(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (mutationInFlight.current || deletedPaymentIds.current.has(paymentId) || !estimate.id) return;
    const payment = payments.find((candidate) => candidate.id === paymentId);
    if (!payment) return;
    deletedPaymentIds.current.add(paymentId);
    pendingDeletions.current.add(paymentId);
    setDeletingCount(pendingDeletions.current.size);
    setError('');
    setPayments((current) => current.filter((candidate) => candidate.id !== paymentId));
    deletion.enqueue(paymentId, `${formatCurrency(payment.amount)} payment`, () => {
      deletedPaymentIds.current.delete(paymentId);
      pendingDeletions.current.delete(paymentId);
      setDeletingCount(pendingDeletions.current.size);
      setPayments(current => {
        if (current.some(candidate => candidate.id === paymentId)) return current;
        const restored = [...current];
        restored.splice(Math.min(payments.indexOf(payment), restored.length), 0, payment);
        return restored;
      });
    }, () => { void commitDeletePayment(payment); });
  };

  const commitDeletePayment = async (payment: PaymentRecord) => {
    if (!estimate.id) return;
    const paymentId = payment.id;
    try {
      await deletePayment(estimate.id, paymentId);
    } catch (err) {
      console.error('Error deleting payment:', err);
      deletedPaymentIds.current.delete(paymentId);
      setPayments((current) => current.some((candidate) => candidate.id === paymentId) ? current : [...current, payment]);
      setError('Could not delete the payment. The payment was restored. Please retry deleting it.');
      pendingDeletions.current.delete(paymentId);
      setDeletingCount(pendingDeletions.current.size);
      return;
    }
    try {
      await onUpdate();
    } catch (err) {
      console.error('Error refreshing payments:', err);
      setError('Payment deleted, but the latest records could not be loaded. Please retry refreshing the page.');
    } finally {
      pendingDeletions.current.delete(paymentId);
      setDeletingCount(pendingDeletions.current.size);
    }
  };

  const handleReview = async (paymentId: string, decision: 'approve' | 'reject') => {
    if (mutationInFlight.current || pendingDeletions.current.size > 0 || !estimate.id) return;
    try {
      await reviewPayment(estimate.id, paymentId, decision);
      onUpdate();
    } catch (err) {
      console.error('Error reviewing payment:', err);
      setError('Failed to review payment');
    }
  };

  return (
    <fieldset className="min-w-0" disabled={!canPerform('write:estimates') || (accountKind === 'employee' && !canPerform('write:finances'))}>
    <>
      {deletion.notification}
      {error && <div ref={errorRef} role="alert" tabIndex={-1} className="m-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 scroll-mt-6">{error}</div>}
      {(isSubmitting || deletingCount > 0) && <p role="status" className="px-6 pt-4 text-xs text-gray-500">Saving payment changes…</p>}
      {/* Header */}
      <div className="p-6 border-b border-gray-200">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-orange-100 rounded-lg flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-orange-600" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Payment Records</h2>
              <p className="text-sm text-gray-500">Track all payments received for this estimate</p>
            </div>
          </div>

          <div className="flex gap-4 items-center">
            <div className="text-right">
              <p className="text-xs text-gray-500 mb-1">Current Balance</p>
              <p className={`text-2xl font-bold ${noPaymentRequired ? 'text-gray-600' : currentBalance > 0 ? 'text-orange-600' : 'text-green-600'}`}>
                {formatCurrency(currentBalance)}
              </p>
            </div>
            <div className="relative">
              <button
                onClick={() => {
                  setEditingPayment(null); setAmount(''); setNotes(''); setScheduleEntryId(''); setDate(localPaymentDate());
                  setShowMethodMenu((v) => !v);
                  setShowAddForm(false);
                }}
                className="flex items-center gap-2 px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors shadow-sm text-sm font-medium"
              >
                <Plus className="w-4 h-4" />
                Add Payment
              </button>
              {showMethodMenu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowMethodMenu(false)} />
                  <div
                    className="absolute left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-20 p-1 space-y-1 origin-top animate-dropdown-slide"
                  >
                    {ADD_PAYMENT_METHODS.map((m) => (
                      <button
                        key={m.value}
                        onClick={() => {
                          setMethod(m.value);
                          setShowMethodMenu(false);
                          setShowAddForm(true);
                        }}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm text-gray-700 rounded-lg hover:bg-orange-50 hover:text-orange-700"
                      >
                        {m.icon}
                        {m.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="p-6">
        <ContractorPaymentSchedule estimate={{ ...estimate, payments }} />

        {pendingCashClaims.length > 0 && (
          <div className="mb-8">
            <h3 className="flex items-center gap-2 font-semibold text-amber-800 mb-3">
              <ShieldCheck className="w-4 h-4" /> Pending Approval
            </h3>
            <div className="space-y-3">
              {pendingCashClaims.map((p) => (
                <div key={p.id} className="flex items-start justify-between border border-amber-200 bg-amber-50 rounded-xl p-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-gray-900">{formatCurrency(p.amount)}</span>
                      {getPaymentMethodBadge(p.method)}
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      Claimed by {p.createdBy} on {formatDate(p.createdAt)}
                    </p>
                    {p.notes && <p className="text-sm text-gray-600 mt-1">{p.notes}</p>}
                    {!isSubmitting && (p.method === 'Check' || p.method === 'Zelle') && (
                      <ProofImageUpload estimateId={estimate.id!} payment={p} onUpdate={onUpdate} />
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleReview(p.id, 'reject')}
                      className="px-3 py-1.5 text-sm font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50"
                    >
                      Reject
                    </button>
                    <button
                      onClick={() => handleReview(p.id, 'approve')}
                      className="px-3 py-1.5 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700"
                    >
                      Approve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {showAddForm && (
          <div ref={addFormRef} className="mb-8 p-4 bg-gray-50 border border-gray-200 rounded-lg">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold text-gray-900">{editingPayment ? 'Edit Payment' : 'Record New Payment'}</h3>
              <button onClick={() => setShowAddForm(false)} className="text-gray-500 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Amount Paid</label>
                <div className="flex items-center gap-2">
                  <div className="relative min-w-0 flex-1">
                    <span className="absolute left-3 top-2 text-gray-400">$</span>
                    <CurrencyInput
                      type="number"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      min="0.01"
                      max={Math.max(remainingBalance, 0).toFixed(2)}
                      step="0.01"
                      className="w-full pl-7 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500"
                      placeholder="0.00"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAmount(remainingBalance.toFixed(2));
                      setScheduleEntryId('');
                      setError('');
                    }}
                    disabled={isSubmitting || deletingCount > 0 || remainingBalance <= 0}
                    className="shrink-0 whitespace-nowrap px-3 py-2 text-sm font-semibold text-white bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Paid in Full
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Date Paid</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Payment Method</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as any)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 bg-white"
                >
                  <option value="Cash">Cash</option>
                  <option value="Check">Check</option>
                  <option value="Zelle">Zelle</option>
                  {editingPayment && <><option value="Card">Card</option><option value="Other">Other</option></>}
                </select>
                <p className="text-[11px] text-gray-400 mt-1">
                  Card payments are logged automatically when the client pays online.
                </p>
              </div>
            </div>

            {estimate.paymentSchedule?.entries?.length ? (
              <div className="mb-4">
                <label className="block text-xs font-medium text-gray-700 mb-1">Apply to scheduled payment</label>
                <select
                  value={scheduleEntryId}
                  onChange={(e) => {
                    const selectedId = e.target.value;
                    setScheduleEntryId(selectedId);
                    const entry = estimate.paymentSchedule?.entries.find((candidate) => candidate.id === selectedId);
                    if (entry && estimate.paymentSchedule) {
                      const remaining = Math.max(
                        getEntryAmount(entry, estimate.paymentSchedule, estimate.total) - getEntryPaidAmount(entry, payments),
                        0,
                      );
                      setAmount(remaining.toFixed(2));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 bg-white"
                >
                  <option value="">Not part of the payment schedule</option>
                  {estimate.paymentSchedule.entries.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.description} ({formatCurrency(getEntryAmount(entry, estimate.paymentSchedule!, estimate.total))})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-gray-400 mt-1">Select a scheduled payment to update its received amount and progress.</p>
              </div>
            ) : null}

            <div className="mb-4">
              <label className="block text-xs font-medium text-gray-700 mb-1">Notes (Optional)</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500"
                placeholder="e.g., Check #1234 for initial materials"
                rows={2}
              />
            </div>


            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100 rounded-lg"
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                onClick={handleAddPayment}
                className="px-4 py-1.5 text-sm font-semibold bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-50"
                disabled={isSubmitting || deletingCount > 0 || !amount}
              >
                {isSubmitting ? 'Saving...' : editingPayment ? 'Save Payment' : 'Record Payment'}
              </button>
            </div>
          </div>
        )}


        {payments.length === 0 ? (
          <div className="text-center py-12">
            <div className="w-16 h-16 bg-orange-50 rounded-full flex items-center justify-center mx-auto mb-4">
              {awaitingFirstPayment ? (
                <Clock className="w-8 h-8 text-orange-400" />
              ) : (
                <DollarSign className="w-8 h-8 text-orange-400" />
              )}
            </div>
            {noPaymentRequired ? (
              <>
                <h3 className="text-lg font-medium text-gray-900 mb-2">No payment required</h3>
                <p className="text-sm text-gray-500 mb-6 max-w-md mx-auto">
                  The current estimate total is $0. Payment will be required if the estimate is updated with a charge.
                </p>
              </>
            ) : awaitingFirstPayment ? (
              <>
                <h3 className="text-lg font-medium text-gray-900 mb-2">Invoice Sent, Awaiting Payment</h3>
                <p className="text-sm text-gray-500 mb-6 max-w-md mx-auto">
                  The client can pay online with a card, and it'll show up here automatically. If they pay by cash, check, or
                  Zelle instead, record it below once you've received it.
                </p>
              </>
            ) : (
              <>
                <h3 className="text-lg font-medium text-gray-900 mb-2">No payments recorded yet</h3>
                <p className="text-sm text-gray-500 mb-6 max-w-md mx-auto">
                  Once payments are received for this estimate, record them here to keep track of the remaining balance.
                </p>
              </>
            )}
            {!noPaymentRequired && <button onClick={() => setShowMethodMenu(true)} className="text-orange-600 hover:text-orange-700 font-semibold">
              Record your first payment →
            </button>}
          </div>
        ) : (
          <div className="space-y-4">
            {[...payments]
              .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
              .map((payment) => {
                const isGatewayPending = payment.status === 'pending' && (payment.stripePaymentIntentId || payment.paypalOrderId);
                return (
                  <div
                    key={payment.id}
                    className="group border border-gray-200 rounded-xl p-5 hover:border-orange-200 hover:bg-orange-50/30 transition-all"
                  >
                    <div className="flex items-start justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center gap-3 flex-wrap">
                          <div className="flex items-center gap-2 text-gray-900 font-bold text-lg">
                            {formatCurrency(payment.amount)}
                          </div>
                          {getPaymentMethodBadge(payment.method)}
                          <StatusBadge status={payment.status} />
                          {isGatewayPending && <span className="text-xs text-gray-400">(awaiting confirmation)</span>}
                        </div>

                        <div className="flex items-center gap-4 text-sm text-gray-500">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-4 h-4 text-gray-400" />
                            <span>{formatDate(payment.date.slice(0, 10), { month: 'numeric', day: 'numeric', year: 'numeric' })}</span>
                          </div>
                        </div>

                        {payment.notes && (
                          <p className="text-sm text-gray-600 bg-white/50 p-2 rounded-lg border border-gray-100">
                            {payment.notes}
                          </p>
                        )}

                        {!isSubmitting && !payment.id.startsWith('local-') && (payment.method === 'Check' || payment.method === 'Zelle') && payment.status !== 'rejected' && (
                          <ProofImageUpload estimateId={estimate.id!} payment={payment} onUpdate={onUpdate} />
                        )}

                        <div className="text-[10px] text-gray-400 uppercase tracking-wider font-medium">
                          Recorded by {payment.createdBy} on {new Date(payment.createdAt).toLocaleString()}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {!payment.stripePaymentIntentId && !payment.paypalOrderId && !payment.paymentAttemptState && !['Stripe', 'PayPal'].includes(payment.method) && (
                          <button type="button" disabled={isSubmitting || deletingCount > 0 || payment.id.startsWith('local-')}
                            onClick={() => {
                              setEditingPayment(payment); setAmount(String(payment.amount)); setDate(payment.date.slice(0, 10)); setMethod(payment.method);
                              setNotes(payment.notes || ''); setScheduleEntryId(payment.scheduleEntryId == null ? '' : String(payment.scheduleEntryId));
                              setError(''); setShowMethodMenu(false); setShowAddForm(true);
                              addFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                            }}
                            className="p-2 text-gray-400 hover:text-orange-600 hover:bg-orange-50 rounded-lg sm:opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all"
                            title="Edit payment" aria-label="Edit payment"><Pencil className="w-4 h-4" /></button>
                        )}
                      <button
                        disabled={isSubmitting || !canPerform('delete:estimates') || (accountKind === 'employee' && !canPerform('delete:finances'))} onClick={() => handleDeletePayment(payment.id)}
                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg opacity-0 group-hover:opacity-100 transition-all"
                        title="Delete record"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      </div>
                    </div>
                  </div>
                );
              })}

            <div className="mt-8 pt-6 border-t border-gray-200">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-gray-500">Total Estimate</span>
                    <span className="font-semibold text-gray-900">{formatCurrency(estimate.total)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm text-green-600">
                    <span className="font-medium">Invoice Credit</span>
                    <span className="font-bold">{formatCurrency(totalPaid)}</span>
                  </div>
                  {reservedAmount > 0 && (
                    <div className="text-sm text-amber-700">
                      {formatCurrency(reservedAmount)} reserved by online payments.
                      {' '}{formatCurrency(getRecordableBalance(estimate.total, payments))} available to record.
                      {' '}Resolve or cancel pending online attempts to release their reservations.
                    </div>
                  )}
                  <div className="flex items-center justify-between text-lg border-t pt-2 mt-2">
                    <span className="font-bold text-gray-900">Balance Due</span>
                    <span className={`font-black ${noPaymentRequired ? 'text-gray-600' : currentBalance > 0 ? 'text-orange-600' : 'text-green-600'}`}>
                      {formatCurrency(currentBalance)}
                    </span>
                  </div>
                </div>

                <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-semibold text-gray-700 font-mono tracking-tight uppercase">Overall Progress</span>
                    <span className="text-sm font-bold text-orange-600">{paymentProgress.toFixed(1)}%</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-4 overflow-hidden shadow-inner">
                    <div
                      className={`h-full transition-all duration-1000 ease-out shadow-sm ${
                        noPaymentRequired ? 'bg-gray-400' : currentBalance <= 0 ? 'bg-green-500' : 'bg-gradient-to-r from-orange-400 to-orange-600'
                      }`}
                      style={{ width: `${paymentProgress}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-gray-400 mt-2 text-center uppercase font-bold tracking-widest">
                    {noPaymentRequired ? 'No payment required' : currentBalance <= 0 ? 'Paid in Full' : `${formatCurrency(currentBalance)} Remaining`}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
    </fieldset>
  );
};

const PaymentsTab: React.FC<PaymentsTabProps> = ({ estimate, onUpdate, clientUser, publicReadOnly, publicToken }) => {
  const isClient = !!clientUser || !!publicReadOnly;

  if (isClient) {
    const settings = estimate.clientViewSettings;
    if (settings?.showPaymentsTab === false) return null;
    if (estimate.estimateState !== 'invoice' && estimate.clientState !== 'accepted') {
      return <p className="p-6 text-center text-sm text-gray-600">Payments will appear here after approval.</p>;
    }
    const balanceVisible = settings?.showEstimateTab !== false && settings?.showTotal !== false;
    return (
      <>
        <PaymentRecoveryPanel estimateId={estimate.id!} publicToken={publicToken} customer onUpdate={onUpdate} />
        {balanceVisible
          ? <ClientPaymentsView estimate={estimate} onUpdate={onUpdate} readOnly={!clientUser} publicToken={publicToken} />
          : <p className="p-6 text-center text-sm text-gray-600">Contact your contractor for the current balance.</p>}
      </>
    );
  }

  return (
    <div className="bg-white border border-gray-200 rounded-lg">
      <PaymentRecoveryPanel estimateId={estimate.id!} customer={false} onUpdate={onUpdate} />
      <ContractorPaymentsView estimate={estimate} onUpdate={onUpdate} />
    </div>
  );
};

export default PaymentsTab;
