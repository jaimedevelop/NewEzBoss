import CustomerDocument from './components/CustomerDocument';
import { formatPaymentDate } from '../../services/estimates/paymentDates';
import { EzBossLoader } from '../../mainComponents/ui/EzBossLoader';
import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { FileText, CreditCard, Calendar, MessageCircle } from 'lucide-react';
import { getPublicEstimate } from '../../services/clients/publicEstimate';
import { usePublicEstimateRefresh } from '../../hooks/usePublicEstimateRefresh';
import { useCustomerEstimateVisit } from '../../hooks/useCustomerEstimateVisit';
import { trackEmailOpen } from '../../services/estimates';
import { type Estimate } from '../../services/estimates';
import { isClientViewTabVisible } from '../../services/estimates/estimates.types';
import ClientActionButtons from './components/ClientActionButtons';
import GuestCommentSection from './components/GuestCommentSection';
import ClientWorkOrderTimeline from './components/ClientWorkOrderTimeline';
import PaymentsTab from '../estimates/components/estimateDashboard/paymentsTab/PaymentsTab';
import { getDocumentIdentity } from '../../services/estimates/documentIdentity';


type Tab = 'estimate' | 'payments' | 'timeline' | 'messages';

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'estimate', label: 'Estimate', icon: <FileText className="w-4 h-4" /> },
  { id: 'payments', label: 'Payments', icon: <CreditCard className="w-4 h-4" /> },
  { id: 'timeline', label: 'Timeline', icon: <Calendar className="w-4 h-4" /> },
  { id: 'messages', label: 'Messages', icon: <MessageCircle className="w-4 h-4" /> },
];

const ClientEstimateView: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [estimate, setEstimate] = useState<(Estimate & { id: string }) | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('estimate');
  const [loading, setLoading] = useState(true);
  const [loadedToken, setLoadedToken] = useState<string>();
  const [error, setError] = useState<string | null>(null);

  const ready = !loading && token === loadedToken;
  usePublicEstimateRefresh(token, ready && !!estimate, setEstimate);
  useCustomerEstimateVisit(
    ready ? token : undefined,
    activeTab === 'estimate' || estimate?.clientViewSettings?.showEstimateTab === false ? estimate?.customerContentVersion : undefined,
    trackEmailOpen,
  );

  useEffect(() => {
    if (!token) {
      setError('Missing estimate link.');
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const result = await getPublicEstimate(token);
        if (!active) return;
        if (!result) {
          setError('This estimate link is invalid or has expired.');
          return;
        }
        setEstimate(result);
        setLoadedToken(token);
      } catch (err) {
        if (!active) return;
        console.error('Error loading public estimate:', err);
        setError('Failed to load this estimate.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [token]);

  const refreshEstimate = async () => {
    if (!token) return;
    try {
      const fresh = await getPublicEstimate(token);
      if (fresh) setEstimate(fresh as Estimate & { id: string });
    } catch (err) {
      console.error('Error refreshing estimate:', err);
    }
  };

  const formatCurrency = (n: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n ?? 0);


  const identity = estimate ? getDocumentIdentity(estimate) : null;
  const visibleTabs = estimate
    ? TABS.filter((tab) => isClientViewTabVisible(estimate.clientViewSettings, tab.id)).map((tab) =>
        tab.id === 'estimate' && estimate.estimateState === 'invoice' ? { ...tab, label: 'Invoice' } : tab
      )
    : [];

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [estimate, activeTab, visibleTabs]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <EzBossLoader className="w-8 h-8 text-orange-600 animate-spin" />
      </div>
    );
  }

  if (error || !estimate) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-8 max-w-md w-full text-center">
          <FileText className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-sm text-gray-600">{error ?? 'Estimate not found.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-slate-900 flex-shrink-0">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-center">
          <img src="/EzBossLogo2.png" alt="EzBoss" className="h-20" />
        </div>
      </header>

      <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 flex flex-col flex-1 gap-4">
        {/* Header card */}
        <div className="bg-white border border-gray-200 rounded-2xl px-5 py-4 shadow-sm">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide font-medium mb-0.5">{identity?.title}</p>
              <h1 className="text-xl font-bold text-gray-900">{identity?.primaryNumber}</h1>
              {estimate.estimateState === 'invoice' && estimate.estimateNumber && <p className="text-xs text-gray-400">Estimate reference #{estimate.estimateNumber}</p>}
              {estimate.estimateState !== 'invoice' && estimate.validUntil && <p className="text-sm text-gray-500 mt-0.5">
                Valid until {formatPaymentDate(estimate.validUntil.slice(0, 10))}
              </p>}
            </div>
            <div className="text-right">
              {isClientViewTabVisible(estimate.clientViewSettings, 'estimate') && estimate.clientViewSettings?.showTotal !== false && <>
                <p className="text-xs text-gray-400 uppercase tracking-wide font-medium mb-0.5">Total</p>
                <p className="text-2xl font-bold text-gray-900">{formatCurrency(estimate.total)}</p>
              </>}
              {estimate.clientState && ['accepted', 'denied', 'on-hold', 'expired'].includes(estimate.clientState) && (
                <span className={`inline-block mt-1 text-xs px-2.5 py-1 rounded-full font-medium capitalize ${
                  estimate.clientState === 'accepted' ? 'bg-green-100 text-green-700' :
                  estimate.clientState === 'denied' ? 'bg-red-100 text-red-700' :
                  estimate.clientState === 'on-hold' ? 'bg-yellow-100 text-yellow-700' :
                  'bg-gray-100 text-gray-600'
                }`}>
                  {estimate.clientState.replace('-', ' ')}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Tab bar */}
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="flex border-b border-gray-100 overflow-x-auto">
            {visibleTabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
                  activeTab === tab.id
                    ? 'border-orange-600 text-orange-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'estimate' && isClientViewTabVisible(estimate.clientViewSettings, 'estimate') && (
            <div className="space-y-6 p-5">
              <CustomerDocument key={estimate.id} estimate={estimate} reload={() => getPublicEstimate(token!)} onRefresh={setEstimate} />
              <ClientActionButtons estimate={estimate} onUpdate={refreshEstimate} token={token} />
            </div>
          )}
          <div className={activeTab === 'estimate' ? 'hidden' : 'p-5'}>
            {activeTab === 'payments' && isClientViewTabVisible(estimate.clientViewSettings, 'payments') && (
              <PaymentsTab estimate={estimate} onUpdate={refreshEstimate} publicReadOnly publicToken={token} />
            )}
            {activeTab === 'timeline' && isClientViewTabVisible(estimate.clientViewSettings, 'timeline') && (
              <ClientWorkOrderTimeline estimateId={estimate.id} publicToken={token} />
            )}
            {activeTab === 'messages' && isClientViewTabVisible(estimate.clientViewSettings, 'messages') && (
              <GuestCommentSection estimate={estimate} token={token!} onUpdate={refreshEstimate} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ClientEstimateView;
