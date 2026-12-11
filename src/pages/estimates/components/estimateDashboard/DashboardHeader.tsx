import { EzBossLoader } from '../../../../mainComponents/ui/EzBossLoader';
import { formatDollarAmount } from '../../../../mainComponents/forms/CurrencyInput';
import { useAuthContext } from '../../../../contexts/AuthContext';
import { Link } from 'react-router-dom';
import React, { useState } from 'react';
import { FileText, Printer, Download, DollarSign, Copy, Trash2, Receipt, Loader2, type LucideIcon } from 'lucide-react';
import { RecordDetailHeader } from '../../../../mainComponents/ui/RecordDetailHeader';
import { EstimateActionLabel, EstimateActionStrip } from './EstimateActionStrip';
import TaxConfigModal from './TaxConfigModal';

interface DashboardHeaderProps {
  estimate: {
    id?: string;
    estimateNumber: string;
    estimateState?: string;
    pointOfSale?: boolean;
    invoiceNumber?: string | null;
    sourceEstimateId?: string | null;
    issuedInvoiceId?: string | null;
    issuedInvoiceNumber?: string | null;
    customerName: string;
    viewCount?: number;
    recipientViews?: { recipientEmail: string; viewCount: number }[];
    total?: number;
    taxRate?: number;
  };
  onBack: () => void;
  onTaxRateUpdate?: (newTaxRate: number) => void;
  onDelete?: () => void;
  onDuplicate?: () => void;
  secondaryInfo?: React.ReactNode;
  icon?: LucideIcon;
  backTitle?: string;
  showOptions?: boolean;
  onCreateInvoice?: () => void;
  isIssuingInvoice?: boolean;
  isDuplicating?: boolean;
  onDownloadPdf?: () => void;
  onOpenPdf?: () => void;
  pdfAction?: 'download' | 'print' | null;
}

const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  estimate,
  onBack,
  onTaxRateUpdate,
  onDelete,
  onDuplicate,
  secondaryInfo,
  icon: HeaderIcon = FileText,
  backTitle = 'Back to estimates',
  showOptions = true,
  onCreateInvoice,
  isIssuingInvoice = false,
  isDuplicating = false,
  onDownloadPdf,
  onOpenPdf,
  pdfAction = null
}) => {
  const { canPerform, accountKind } = useAuthContext();
  const [showTaxModal, setShowTaxModal] = useState(false);

  const viewers = (estimate.recipientViews ?? []).filter(viewer => viewer.viewCount > 0);
  const unknownViews = Math.max(0, (estimate.viewCount ?? 0) - viewers.reduce((sum, viewer) => sum + viewer.viewCount, 0));
  const viewDetails = [...viewers.map(viewer => `${viewer.recipientEmail}: ${viewer.viewCount} ${viewer.viewCount === 1 ? 'view' : 'views'}`), ...(unknownViews ? [`Unidentified / shared link: ${unknownViews} views`] : [])].join('\n') || 'No client views yet.';

  const handleTaxRateSave = (newTaxRate: number) => {
    if (onTaxRateUpdate) {
      onTaxRateUpdate(newTaxRate);
    }
    setShowTaxModal(false);
  };

  const handleDuplicate = () => {
    if (onDuplicate) {
      onDuplicate();
    }
  };

  const handleDelete = () => {
    const confirmed = window.confirm(
      estimate.pointOfSale
        ? 'Delete this point-of-sale transaction? Its linked documents will move to Recently Deleted and the generated finance entry will be hidden. The documents will be permanently deleted after 30 days.'
        : `Delete this ${estimate.estimateState === 'invoice' ? 'invoice' : 'estimate'}? It will stay in Recently Deleted for 30 days.`
    );
    if (confirmed && onDelete) {
      onDelete();
    }
  };

  return (
    <>
      <RecordDetailHeader
        title={estimate.estimateState === 'invoice' ? estimate.invoiceNumber || 'Number pending' : estimate.estimateNumber}
        icon={HeaderIcon}
        backTitle={backTitle}
        onBack={onBack}
        actionsAtTitle={showOptions}
        actions={showOptions ? (
          <EstimateActionStrip
            actionKey={[Boolean(onTaxRateUpdate), Boolean(onDuplicate), Boolean(onCreateInvoice), Boolean(onDelete)].join(':')}
            leading={<>
              <button
                type="button"
                disabled={!onOpenPdf || pdfAction !== null}
                aria-busy={pdfAction === 'print'}
                onClick={onOpenPdf}
                aria-label="Print"
              >
                {pdfAction === 'print' ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden="true" /> : <Printer className="w-4 h-4" aria-hidden="true" />}
                <EstimateActionLabel>Print</EstimateActionLabel>
              </button>
              <button
                type="button"
                disabled={!onDownloadPdf || pdfAction !== null}
                aria-busy={pdfAction === 'download'}
                onClick={onDownloadPdf}
                aria-label="Download PDF"
              >
                {pdfAction === 'download' ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />}
                <EstimateActionLabel>Download PDF</EstimateActionLabel>
              </button>
              {onTaxRateUpdate && (
                <button
                  disabled={!canPerform('write:estimates')} onClick={() => setShowTaxModal(true)}
                  type="button" aria-label="Edit Tax Rate"
                >
                  <DollarSign className="w-4 h-4" aria-hidden="true" />
                  <EstimateActionLabel>Edit Tax Rate</EstimateActionLabel>
                </button>
              )}
            </>}
            trailing={<>
              {onDuplicate && (
                <button
                  disabled={isDuplicating || !canPerform('write:estimates')}
                  onClick={handleDuplicate}
                  type="button" aria-label="Duplicate" aria-busy={isDuplicating}
                >
                  {isDuplicating ? <EzBossLoader className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                  <EstimateActionLabel>{isDuplicating ? 'Duplicating…' : 'Duplicate'}</EstimateActionLabel>
                </button>
              )}
              {onCreateInvoice && (
                <button
                  disabled={isIssuingInvoice || !canPerform('write:estimates') || (accountKind === 'employee' && !canPerform('write:finances'))}
                  onClick={() => {
                    if (window.confirm('Create an invoice from this document? A separate invoice will be created and linked to this estimate.')) {
                      onCreateInvoice();
                    }
                  }}
                  type="button" aria-label="Create Invoice" aria-busy={isIssuingInvoice}
                  className="estimate-invoice estimate-default"
                >
                  {isIssuingInvoice ? <EzBossLoader className="w-4 h-4 animate-spin" /> : <Receipt className="w-4 h-4" aria-hidden="true" />}
                  <EstimateActionLabel>Create Invoice</EstimateActionLabel>
                </button>
              )}
              {onDelete && (
                <button
                  disabled={!canPerform('delete:estimates')} onClick={handleDelete}
                  type="button" aria-label="Delete" className="estimate-delete estimate-default"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <EstimateActionLabel>Delete</EstimateActionLabel>
                </button>
              )}
            </>}
          />
        ) : undefined}
      >
        {estimate.sourceEstimateId && (
          <Link className="inline-block mb-2 text-sm font-medium text-orange-600 hover:underline" to={`/estimates/${estimate.sourceEstimateId}`}>Estimate: {estimate.estimateNumber}</Link>
        )}
        {estimate.issuedInvoiceId && (
          <Link className="inline-block mb-2 text-sm font-medium text-orange-600 hover:underline" to={`/estimates/${estimate.issuedInvoiceId}`}>Invoice: {estimate.issuedInvoiceNumber}</Link>
        )}
        {secondaryInfo ?? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-gray-600">{estimate.customerName}{estimate.pointOfSale && ' · Point of Sale'}</p>
            <span className="text-gray-400">•</span>
            <p className="text-lg font-semibold text-gray-900">
              ${formatDollarAmount((estimate.total ?? 0))}
            </p>
            <div className="basis-full">
              <p tabIndex={0} title={`${viewDetails}\nViews are attributed to the email link recipient; forwarded links count toward that recipient.`} className="w-fit max-w-full text-sm text-gray-500 cursor-help border-b border-dotted border-gray-300">
              {viewers.length > 1 ? 'Clients have viewed' : 'Client has viewed'} {estimate.estimateState === 'invoice' ? 'Invoice' : estimate.estimateState === 'change-order' ? 'Change Order' : 'Estimate'} {estimate.viewCount ?? 0} {(estimate.viewCount ?? 0) === 1 ? 'time' : 'times'}.
              </p>
            </div>
          </div>
        )}
      </RecordDetailHeader>

      {/* Tax Configuration Modal */}
      {showTaxModal && (
        <TaxConfigModal
          currentTaxRate={estimate.taxRate || 0}
          estimateId={estimate.id || ''}
          onClose={() => setShowTaxModal(false)}
          onSave={handleTaxRateSave}
        />
      )}
    </>
  );
};

export default DashboardHeader;
