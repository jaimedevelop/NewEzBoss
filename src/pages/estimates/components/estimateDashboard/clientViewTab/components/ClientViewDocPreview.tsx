import { PriceEditor } from './PriceEditor';
import { formatDollarAmount } from '../../../../../../mainComponents/forms/CurrencyInput';
import React from 'react';
import { PreviewSort, PreviewSortRow, PreviewDragHandle, orderedIds } from './SortablePreview';
import { AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Estimate, EstimateGroup, ClientViewSettings, LineItem } from '../../../../../../services/estimates/estimates.types';
import { formatPaymentDate } from '../../../../../../services/estimates/paymentDates';
import { getDocumentIdentity } from '../../../../../../services/estimates/documentIdentity';
import { formatPhoneNumber, type Client } from '../../../../../../services/clients';
// TODO: bring back Package, Briefcase, Wrench, Truck, HelpCircle icons for line item types when inventory/collections are reconnected

interface ClientViewDocPreviewProps {
    estimate: Estimate;
    client?: Client | null;
    settings: ClientViewSettings;
    groups: EstimateGroup[];
    selectingGroupId?: string | null;
    onToggleItemInGroup?: (itemId: string, groupId: string) => void;
    onGroupPriceChange?: (scope: { mode: 'group'; groupId: string | null } | { mode: 'type'; category: string }, targetTotal: number) => Promise<void>;
    onPriceChange?: (itemId: string, unitPrice: number) => Promise<void>;
    onReorder?: (scope: string, ids: string[]) => void;
    showMissingAddressWarning?: boolean;
    customerView?: boolean;
    deferPictures?: boolean;
    companyInfo?: {
        companyName?: string;
        address?: string;
        city?: string;
        state?: string;
        zipCode?: string;
        logoUrl?: string;
        phone?: string;
        website?: string;
        email?: string;
        licenses?: { type: string; number: string }[];
    };
}

export const ClientViewDocPreview: React.FC<ClientViewDocPreviewProps> = ({
    estimate,
    client = estimate.clientSnapshot,
    settings,
    groups,
    selectingGroupId,
    onToggleItemInGroup,
    companyInfo = {
        companyName: estimate.contractorCompany, address: estimate.contractorCompanyAddress,
        logoUrl: estimate.contractorCompanyLogo, phone: estimate.contractorCompanyPhone,
        website: estimate.contractorCompanyWebsite, email: estimate.contractorCompanyEmail,
        licenses: estimate.contractorCompanyLicenses,
    },
    onReorder,
    onPriceChange,
    onGroupPriceChange,
    customerView = false,
    deferPictures = false,
    showMissingAddressWarning = false
}) => {
    const identity = getDocumentIdentity(estimate);
    const recipientEmail = client?.billTo === 'company'
        ? client.invoiceEmail?.trim()
        : estimate.customerEmail;
    const recipientPhone = client?.billTo === 'company'
        ? client.companyPhone?.trim()
        : estimate.customerPhone;
    const pictures = settings.addImagesToEstimate ? (estimate.pictures ?? []) : [];
    const isPriceHidden = (item: LineItem) => item.pricesRedacted
        || groups.some(group => group.id === item.groupId && group.showPrice === false);
    const renderLineItem = (item: LineItem) => {
        if (settings.hiddenLineItems?.includes(item.id)) return null;

        const showPrice = settings.showItemPrices && !isPriceHidden(item);
        const isConsolidated = (item as any).isConsolidated;
        const isSelected = selectingGroupId && item.groupId === selectingGroupId;

        return (
            <div
                style={{ paddingTop: settings.layout?.itemSpacing ?? 12, paddingBottom: settings.layout?.itemSpacing ?? 12 }}
                key={item.id}
                className={`flex items-center gap-2 sm:gap-6 py-3 border-b border-gray-100 last:border-0 transition-colors ${selectingGroupId ? 'cursor-pointer hover:bg-orange-50/50 px-4 -mx-4 rounded-lg' : ''
                    }`}
                onClick={() => {
                    if (selectingGroupId && onToggleItemInGroup) {
                        onToggleItemInGroup(item.id, selectingGroupId);
                    }
                }}
            >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                    {selectingGroupId && (
                        <div className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${isSelected ? 'bg-orange-500 border-orange-500 text-white' : 'border-gray-300 bg-white'
                            }`}>
                            {isSelected && (
                                <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 stroke-[4px] stroke-current fill-none">
                                    <polyline points="20 6 9 17 4 12" />
                                </svg>
                            )}
                        </div>
                    )}
                    {/* TODO: bring back line item type icon (product/labor/tool/equipment) when inventory/collections are reconnected */}
                    <div className="min-w-0 flex-1">
                        <p style={{ fontSize: settings.layout?.textSize ?? 14 }} className={`relative break-words text-sm font-medium ${isSelected ? 'text-orange-900' : 'text-gray-900'}`}><PreviewDragHandle />{item.name?.trim() || item.description}</p>
                        {!showPrice && !isConsolidated && <p className="text-xs text-gray-500">Qty {item.quantity}</p>}
                        {item.name?.trim() && item.description?.trim() && <p className="mt-1 text-xs text-gray-500 whitespace-pre-wrap break-words">{item.description}</p>}
                    </div>
                </div>
                {showPrice && (
                    <div style={{ width: settings.layout?.priceWidth ?? 112 }} className="max-w-[45%] shrink-0 text-right">
                        {onPriceChange && !isConsolidated && !item.adjustmentKind && !selectingGroupId ? (
                            <PriceEditor key={item.id} item={item} onSave={onPriceChange} />
                        ) : onGroupPriceChange && isConsolidated && !selectingGroupId ? (
                            <PriceEditor key={item.id} item={item} label="Group total" onSave={(_, value) => onGroupPriceChange({ mode: 'type', category: item.description }, value)} />
                        ) : <>
                            <p className="text-sm font-semibold text-gray-900">${formatDollarAmount(item.total)}</p>
                            {!isConsolidated && <p className="text-[10px] text-gray-400">{item.quantity} @ ${formatDollarAmount(item.unitPrice)}</p>}
                        </>}
                    </div>
                )}
            </div>
        );
    };

    const groupedItems = React.useMemo(() => {
        const result: Record<string, LineItem[]> = Object.create(null);

        if (settings.displayMode === 'list') {
            result['General'] = estimate.lineItems;
        } else if (settings.displayMode === 'byType') {
            const redactedTypes = new Set<string>();
            const totalsByType: Record<string, number> = {};
            const itemTypes: Record<string, string> = {
                'product': 'Materials',
                'labor': 'Labor',
                'tool': 'Tools & Equipment',
                'equipment': 'Tools & Equipment'
            };

            estimate.lineItems.forEach(item => {
                if (settings.hiddenLineItems?.includes(item.id)) return;

                const category = itemTypes[item.type as string] || 'Other';
                if (isPriceHidden(item)) redactedTypes.add(category);
                totalsByType[category] = (totalsByType[category] || 0) + (item.total || 0);
            });

            // Return summarized items
            Object.entries(totalsByType).forEach(([category, total]) => {
                // Determine icon type for the category
                let iconType: any = 'custom';
                if (category === 'Materials') iconType = 'product';
                else if (category === 'Labor') iconType = 'labor';
                else if (category === 'Tools & Equipment') iconType = 'tool';

                result[category] = [{
                    id: `summary-${category}`,
                    description: category,
                    total: total,
                    quantity: 1,
                    unitPrice: total,
                    type: iconType,
                    pricesRedacted: redactedTypes.has(category),
                    isConsolidated: true
                } as any];
            });
        } else if (settings.displayMode === 'byGroup') {
            estimate.lineItems.forEach(item => {
                const group = groups.find(g => g.id === item.groupId);
                const name = group?.name || 'General';
                // Preserve saved name-based order while separating duplicate names and ungrouped rows.
                const duplicate = group && (name === 'General' || groups.find(g => g.name === name)?.id !== group.id);
                const key = duplicate ? `${name}:${group.id}` : name;
                (result[key] ??= []).push(item);
            });
        }

        return result;
    }, [estimate.lineItems, settings.displayMode, settings.hiddenLineItems, groups]);

    const sectionScope = `sections:${settings.displayMode}`;
    const sectionIds = orderedIds(Object.keys(groupedItems).filter(name => groupedItems[name].some(item => !settings.hiddenLineItems?.includes(item.id))), settings.presentationOrder?.[sectionScope]);

    const calculateGroupTotal = (items: LineItem[]) => {
        return items
            .filter(item => !settings.hiddenLineItems?.includes(item.id))
            .reduce((sum, item) => sum + item.total, 0);
    };

    // Customer line items may be redacted; use the authoritative summary.
    const subtotal = estimate.subtotal;
    const discountAmount = estimate.discountAmount ?? (estimate.discountType === 'percentage'
      ? subtotal * ((estimate.discount || 0) / 100)
      : estimate.discount || 0);
    const tax = estimate.tax;
    const total = estimate.total;
    const paymentsVisible = settings.showPaymentsTab !== false;
    const paymentSchedule = paymentsVisible ? estimate.paymentSchedule : undefined;
    const scheduleEntries = paymentSchedule?.entries ?? [];
    const recordedPayments = (paymentsVisible ? estimate.payments ?? [] : []).filter((payment) => payment.status === 'approved');
    const totalPaid = recordedPayments.reduce((sum, payment) => sum + payment.amount, 0);
    const remainingTotal = Math.max(Math.round((total - totalPaid) * 100) / 100, 0);
    const formatDate = (value?: string | null) => formatPaymentDate(value?.slice(0, 10));
    const scheduledAmount = (value: number) => paymentSchedule?.mode === 'percentage'
        ? total * value / 100
        : value;

    return (
        <div className="w-full max-w-[800px] mx-auto">
        <div data-pdf-page="estimate" className="w-full bg-white shadow-2xl rounded-sm min-h-[1000px] flex flex-col">
            {/* Document Header */}
            <div className="p-4 sm:p-12 border-b-2 border-gray-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-12 items-start [overflow-wrap:anywhere]">
                    <div>
                        <h1 className="text-2xl sm:text-4xl font-bold text-gray-900 tracking-tight">{identity.title}</h1>
                        <p className="text-gray-500 mt-1 uppercase tracking-widest text-sm">#{identity.primaryNumber}</p>
                        {estimate.estimateState === 'invoice' && estimate.estimateNumber && <p className="text-gray-400 mt-1 text-xs">Estimate reference #{estimate.estimateNumber}</p>}
                        <div className="mt-8">
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-2">Recipient</p>
                            <p className="font-bold text-gray-900">{estimate.customerName || 'Client Name'}</p>
                            <div className="text-sm text-gray-500">
                                {recipientEmail && <p>{recipientEmail}</p>}
                                {recipientPhone && <p>{formatPhoneNumber(recipientPhone)}</p>}
                            </div>
                            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,135px),1fr))] gap-6 text-sm text-gray-500">
                                {(client || !customerView) && <div>
                                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Billing Address</p>
                                    <AddressLines
                                        address={client ? client.billingAddress : estimate.serviceAddress}
                                        address2={client ? client.billingAddress2 : estimate.serviceAddress2}
                                        city={client ? client.billingCity : estimate.serviceCity}
                                        state={client ? client.billingState : estimate.serviceState}
                                        zipCode={client ? client.billingZipCode : estimate.serviceZipCode}
                                        placeholder="Billing Address"
                                    />
                                </div>}
                                <div>
                                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Service Address</p>
                                    <AddressLines
                                        address={estimate.serviceAddress}
                                        address2={estimate.serviceAddress2}
                                        city={estimate.serviceCity}
                                        state={estimate.serviceState}
                                        zipCode={estimate.serviceZipCode}
                                        placeholder="Service Address"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="text-right">
                        {companyInfo?.logoUrl ? (
                            <img src={companyInfo.logoUrl} alt="Company Logo" className="w-16 h-16 object-contain ml-auto mb-4" />
                        ) : (
                            <div className="w-16 h-16 bg-orange-600 rounded-xl ml-auto mb-4" />
                        )}
                        <p className="font-bold text-gray-900">{companyInfo?.companyName || 'Your Company Name'}</p>
                        <div className="flex items-center justify-end gap-1.5 text-sm text-gray-500">
                            <p className="whitespace-pre-line">{companyInfo?.address?.trim() || 'No Business Address'}</p>
                            {!customerView && !estimate.contractorCompanyAddressComplete && (
                                <span className="group relative inline-flex">
                                    <button type="button" aria-label="Incomplete business address" aria-describedby={showMissingAddressWarning ? "missing-business-address-help" : undefined} className="rounded text-amber-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-600">
                                        <AlertCircle className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                    {showMissingAddressWarning && <span data-html2canvas-ignore="true" id="missing-business-address-help" role="tooltip" className="invisible absolute right-0 top-full z-20 w-64 pt-2 text-left opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
                                        <span className="block rounded-lg bg-gray-900 p-3 text-xs leading-relaxed text-white shadow-lg">
                                            You can fill this address on the <Link to="/settings?tab=company#business-address" className="font-semibold text-orange-300 underline hover:text-orange-200">Company Information</Link> tab on the Settings Page
                                        </span>
                                    </span>}
                                </span>
                            )}
                        </div>
                        {(companyInfo?.city || companyInfo?.state || companyInfo?.zipCode) && (
                            <p className="text-sm text-gray-500">
                                {companyInfo.city}{companyInfo.city && (companyInfo.state || companyInfo.zipCode) ? ', ' : ''}
                                {companyInfo.state} {companyInfo.zipCode}
                            </p>
                        )}
                        {companyInfo?.phone && (
                            <p className="text-sm text-gray-500">{formatPhoneNumber(companyInfo.phone)}</p>
                        )}
                        {companyInfo?.email && (
                            <p className="text-sm text-gray-500">{companyInfo.email}</p>
                        )}
                        {companyInfo?.website && (
                            <p className="text-sm text-gray-500">{companyInfo.website}</p>
                        )}
                        {companyInfo?.licenses && companyInfo.licenses.filter(l => l.number).length > 0 && (
                            <p className="text-[11px] text-gray-400 mt-1">
                                {companyInfo.licenses
                                    .filter(l => l.number)
                                    .map(l => (l.type ? `${l.type} License # ${l.number}` : `License # ${l.number}`))
                                    .join(' · ')}
                            </p>
                        )}
                        <div className="mt-3 text-sm text-gray-500">
                            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Date</p>
                            <p className="font-medium text-gray-900">{formatPaymentDate((estimate.createdDate || estimate.createdAt)?.slice(0, 10), { month: 'numeric', day: 'numeric', year: 'numeric' })}</p>
                            {estimate.estimateState !== 'invoice' && estimate.validUntil && (
                              <p className="text-gray-500 text-xs">Valid until {formatPaymentDate(estimate.validUntil.slice(0, 10))}</p>
                            )}
                        </div>
                        {estimate.poNumber && (
                            <div className="mt-3 text-sm text-gray-500">
                                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">P.O. Number</p>
                                <p className="font-medium text-gray-900">{estimate.poNumber}</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Document Body */}
            <div className="flex-1 p-4 sm:p-12">
      {estimate.projectDescription?.trim() && <p className="mb-6 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700">{estimate.projectDescription}</p>}
                <div className="flex flex-col" style={{ gap: settings.layout?.sectionSpacing ?? 40 }}>
                    <PreviewSort ids={sectionIds} onChange={onReorder && settings.displayMode !== 'list' ? ids => onReorder(sectionScope, ids) : undefined}>
                    {sectionIds.map(groupName => {
                        const items = groupedItems[groupName];
                        const itemScope = `items:${settings.displayMode}:${groupName}`;
                        const itemIds = orderedIds(items.filter(item => !settings.hiddenLineItems?.includes(item.id)).map(item => item.id), settings.presentationOrder?.[itemScope]);
                        const visibleItems = items.filter(item => !settings.hiddenLineItems?.includes(item.id));
                        if (visibleItems.length === 0) return null;

                        const groupSettings = groups.find(g => g.id === visibleItems[0].groupId);
                        const heading = settings.displayMode === 'byGroup' ? groupSettings?.name || 'General' : groupName;
                        const savedTotal = estimate.groupTotals?.[groupSettings?.id ?? 'general'];
                        const groupTotal = savedTotal ?? calculateGroupTotal(items);
                        // Hide group prices if explicitly disabled OR if we are in byType mode (which is consolidated)
                        const showGroupPrice = settings.displayMode === 'byGroup' && settings.showGroupPrices
                            && (groupSettings?.showPrice ?? true)
                            && (savedTotal != null || !visibleItems.some(item => item.pricesRedacted));
                        const showHeader = settings.displayMode !== 'byType';

                        return (
                            <PreviewSortRow key={groupName} id={groupName} label={heading} enabled={Boolean(onReorder && settings.displayMode !== 'list')}>
                            <div>
                                {showHeader && (
                                    <div className="flex items-center justify-between gap-2 [overflow-wrap:anywhere] border-b-2 border-gray-900 pb-2 mb-4">
                                        <div>
                                            <h3 className="text-base font-bold text-gray-900 uppercase tracking-wide leading-tight">{heading}</h3>
                                            {settings.displayMode === 'byGroup' && groupSettings?.description && (
                                                <p className="text-[11px] text-gray-500 font-normal normal-case mt-0.5">{groupSettings.description}</p>
                                            )}
                                        </div>
                                        {showGroupPrice && (
                                            <div className="max-w-[45%] shrink-0 text-right">
                                                {onGroupPriceChange && !selectingGroupId && settings.displayMode === 'byGroup' ? <PriceEditor
                                                    key={groupSettings?.id ?? 'general'}
                                                    item={{ id: groupSettings?.id ?? 'general', description: heading, quantity: 1, unitPrice: groupTotal, total: groupTotal }}
                                                    label="Group total" onSave={(_, value) => onGroupPriceChange({ mode: 'group', groupId: groupSettings?.id ?? null }, value)} /> : <span className="text-base font-bold text-gray-900">${formatDollarAmount(groupTotal)}</span>}
                                            </div>
                                        )}
                                    </div>
                                )}
                                <div className="divide-y divide-gray-100">
                                    <PreviewSort ids={itemIds} onChange={onReorder && settings.displayMode !== 'byType' ? ids => onReorder(itemScope, ids) : undefined}>
                                        {itemIds.map(id => {
                                            const item = items.find(item => item.id === id)!;
                                            return <PreviewSortRow inlineHandle key={id} id={id} label={item.name || item.description} enabled={Boolean(onReorder && settings.displayMode !== 'byType')}>{renderLineItem(item)}</PreviewSortRow>;
                                        })}
                                    </PreviewSort>
                                </div>
                            </div>
                            </PreviewSortRow>
                        );
                    })}
                    </PreviewSort>
                </div>
            </div>

            {paymentsVisible && (settings.showTotal || scheduleEntries.length > 0 || recordedPayments.length > 0) && (
                <div className="px-4 sm:px-12 pb-6">
                    <div className="w-full max-w-sm ml-auto space-y-4 text-right">
                        {scheduleEntries.length > 0 && (
                            <section>
                                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-2">Payment Schedule</h3>
                                <div className="divide-y divide-gray-100 border-y border-gray-100">
                                    {scheduleEntries.map((entry) => (
                                        <div key={entry.id} className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-1 py-2 text-sm break-inside-avoid">
                                            <span className="min-w-0 break-words font-medium text-gray-900">{entry.description}</span>
                                            <span className="text-gray-700">
                                                {entry.dueDate && <>{formatDate(entry.dueDate)} <span className="text-gray-400">·</span> </>}
                                                {paymentSchedule?.mode === 'percentage' ? `${entry.value}%` : `$${formatDollarAmount(scheduledAmount(entry.value))}`}
                                                {settings.showTotal && paymentSchedule?.mode === 'percentage' && <span className="ml-2 text-gray-500">(${formatDollarAmount(scheduledAmount(entry.value))})</span>}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}
                        {settings.showTotal && (
                            <div className="flex flex-wrap items-start justify-end gap-6 text-right break-inside-avoid">
                                <div>
                                    <p className="text-sm text-gray-500">Total Paid</p>
                                    <p className="mt-1 text-lg font-bold text-green-700">${formatDollarAmount(totalPaid)}</p>
                                </div>
                                <div>
                                    <p className="text-sm text-gray-500">Remaining Total</p>
                                    <p className="mt-1 text-lg font-bold text-orange-600">${formatDollarAmount(remainingTotal)}</p>
                                </div>
                            </div>
                        )}
                        {recordedPayments.length > 0 && (
                            <section>
                                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-2">Payment History</h3>
                                <div className="divide-y divide-gray-100 border-y border-gray-100">
                                    {recordedPayments.slice().sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).map((payment, index) => {
                                        const scheduledName = payment.scheduleEntryId
                                            ? scheduleEntries.find((entry) => entry.id === payment.scheduleEntryId)?.description
                                            : undefined;
                                        const methodLabel = payment.method === 'Cash' ? 'Cash Payment'
                                            : payment.method === 'Zelle' ? 'Bank Transfer'
                                            : payment.method === 'Check' ? 'Check Payment'
                                            : `${payment.method} Payment`;
                                        return (
                                            <div key={payment.id} className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-1 py-2 text-sm break-inside-avoid">
                                                <span className="min-w-0 break-words font-medium text-gray-900">{scheduledName || payment.notes || `Payment ${index + 1}`} <span className="font-normal text-gray-500">· {methodLabel}</span></span>
                                                <span className="text-gray-700">{formatDate(payment.date)} <span className="text-gray-400">·</span> ${formatDollarAmount(payment.amount)}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        )}
                    </div>
                </div>
            )}

            {/* Document Footer / Totals */}
            <div data-pdf-totals className="p-4 sm:p-12 bg-gray-50 mt-auto border-t border-gray-100">
                <div className="w-full max-w-xs ml-auto space-y-3">
                    {settings.showSubtotal && (
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Subtotal</span>
                            <span className="font-medium text-gray-900">${formatDollarAmount(subtotal)}</span>
                        </div>
                    )}
                    {(settings.showSubtotal || settings.showTotal) && discountAmount > 0 && (
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">
                                Discount{settings.showSubtotal && estimate.discountType === 'percentage' ? ` (${estimate.discount}%)` : ''}
                            </span>
                            <span className="font-medium text-green-700">-${formatDollarAmount(discountAmount)}</span>
                        </div>
                    )}
                    {settings.showTax && (
                        <div className="flex justify-between text-sm">
                            <span className="text-gray-500">Tax ({estimate.taxRate || 0}%)</span>
                            <span className="font-medium text-gray-900">${formatDollarAmount(tax)}</span>
                        </div>
                    )}
                    {settings.showTotal && (
                        <div className="flex justify-between text-lg font-bold border-t border-gray-200 pt-3 mt-3">
                            <span className="text-gray-900">Total</span>
                            <span className="text-orange-600">${formatDollarAmount(total)}</span>
                        </div>
                    )}
                </div>

                <div className="mt-12 pt-8 border-t border-gray-200">
                    <p className="text-[10px] text-gray-400 text-center uppercase tracking-widest">
                        Thank you for your business!
                    </p>
                </div>
            </div>
        </div>
        {pictures.length > 0 && pictures.map((picture, index) => (
                <section key={picture.id} data-pdf-page={index === 0 ? 'pictures' : `picture-${index + 1}`} className="estimate-pictures-page mt-6 w-full bg-white shadow-2xl rounded-sm sm:min-h-[1000px] p-4 sm:p-12">
                    {index === 0 && <h1 className="text-3xl font-bold text-gray-900 tracking-tight mb-8">Pictures</h1>}
                    <figure className="break-inside-avoid">
                        <img
                            src={deferPictures ? undefined : picture.url}
                            data-pdf-src={deferPictures ? picture.url : undefined}
                            data-pdf-picture-id={picture.id}
                            loading="lazy"
                            alt={picture.description || 'Estimate picture'}
                            className="w-full max-h-[650px] object-contain"
                        />
                        {picture.description?.trim() && <figcaption className="mt-3 text-sm text-gray-700 whitespace-pre-wrap">{picture.description}</figcaption>}
                    </figure>
                </section>
            ))}
        </div>
    );
};

const AddressLines: React.FC<{
    address?: string;
    address2?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    placeholder: string;
}> = ({ address, address2, city, state, zipCode, placeholder }) => {
    if (!address && !address2 && !city && !state && !zipCode) return <p>{placeholder}</p>;
    return (
        <>
            {address && <p>{address}</p>}
            {address2 && <p>{address2}</p>}
            {(city || state || zipCode) && (
                <p>
                    {city}{city && (state || zipCode) ? ', ' : ''}
                    {state}{state && zipCode ? ' ' : ''}{zipCode}
                </p>
            )}
        </>
    );
};
