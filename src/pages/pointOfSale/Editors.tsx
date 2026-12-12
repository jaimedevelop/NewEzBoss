import { laborMaterialSubtotal } from '../../services/inventory/labor/materialPricing';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import ModalPortal from '../../mainComponents/ui/ModalPortal';
import { listHierarchy } from '../../services/categories/hierarchyApi';
import type { HierarchyItemType, HierarchyLevel, HierarchyRow } from '../../services/categories/hierarchyApi';
import { inventoryLevels, inventoryTabs, searchInventory } from './inventorySearch';
import type { CategoryFilters, InventorySelection } from './inventorySearch';
import type { LaborItem } from '../../services/inventory/labor/labor.types';
import { clientPrice, defaultReceiptSettings, money, receiptPapers, receiptSectionSpacings, saleItemSource, toCents } from './register';
import type { Charge, CheckoutMode, ReceiptSettings, RegisterSettings, SaleItem, SaleItemSource } from './register';

import { customerEmailPattern, customerPhoneDigits } from '../../utils/customerContact';
import { formatPhoneNumber } from '../../utils/phoneNumber';

export const primary = 'primary bg-gradient-to-r from-orange-700 to-orange-600 hover:from-orange-800 hover:to-orange-700';
export const input = 'mt-1 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200';
export const iconButton = 'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-orange-100 hover:text-orange-800 focus-visible:outline-orange-600';

export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <ModalPortal>
      <dialog ref={dialog} aria-labelledby="pos-dialog-title" onCancel={event => { event.preventDefault(); onClose(); }}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-3 sm:px-6">
          <h2 id="pos-dialog-title" className="text-xl font-bold">{title}</h2>
          <button type="button" aria-label="Close" className={iconButton} onClick={onClose}><X size={19} /></button>
        </div>
        <div className="p-5 sm:p-6">{children}</div>
      </dialog>
    </ModalPortal>
  );
}

const hierarchyParents: Partial<Record<HierarchyLevel, HierarchyLevel>> = {
  section: 'trade', category: 'section', subcategory: 'category', type: 'subcategory', size: 'trade',
};

type InventorySearch = { request: string; items?: InventorySelection[]; nextCursor?: string | null; error?: string };

function InventoryDropdown({ kind, onSelect }: { kind: HierarchyItemType; onSelect: (item: InventorySelection) => void }) {
  const tab = inventoryTabs.find(entry => entry.kind === kind)!;
  const [filters, setFilters] = useState<CategoryFilters>({});
  const [hierarchy, setHierarchy] = useState<Partial<Record<HierarchyLevel, HierarchyRow[]>>>({});
  const [hierarchyError, setHierarchyError] = useState(false);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<InventorySearch>();
  const [cursorLoading, setCursorLoading] = useState<string>();
  const [scrolledToEnd, setScrolledToEnd] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const query = search.trim();
  const request = JSON.stringify([query, filters]);
  const current = results?.request === request ? results : undefined;

  useEffect(() => {
    let active = true;
    Promise.all(inventoryLevels(kind).map(async level => [level, await listHierarchy(level, kind)] as const))
      .then(entries => { if (active) setHierarchy(Object.fromEntries(entries)); })
      .catch(() => { if (active) setHierarchyError(true); });
    return () => { active = false; };
  }, [kind]);

  const matchesParents = (level: HierarchyLevel, row: HierarchyRow): boolean => {
    const parent = hierarchyParents[level];
    if (!parent) return true;
    const parentId = String(row[`${parent}Id`]);
    const selected = filters[`${parent}Id`];
    if (selected && selected !== parentId) return false;
    const parentRow = hierarchy[parent]?.find(option => String(option.id) === parentId);
    return !parentRow || matchesParents(parent, parentRow);
  };

  const chooseFilter = (level: HierarchyLevel, value: string) => {
    const levels = inventoryLevels(kind);
    const next = { ...filters };
    const dependent = level === 'trade' ? levels.slice(1)
      : level === 'size' ? [] : levels.slice(levels.indexOf(level) + 1).filter(child => child !== 'size');
    for (const child of dependent) delete next[`${child}Id`];
    if (value) next[`${level}Id`] = value;
    else delete next[`${level}Id`];
    setFilters(next);
    setScrolledToEnd(false);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      const response = await searchInventory(kind, filters, query);
      if (active) setResults({ request, ...response });
    }, query ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [open, query, kind, filters, request]);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [open]);

  const loadMore = async () => {
    const cursor = current?.nextCursor;
    if (!cursor || cursorLoading === cursor) return;
    setCursorLoading(cursor);
    const response = await searchInventory(kind, filters, query, cursor);
    setResults(previous => {
      if (!previous || previous.request !== request || previous.nextCursor !== cursor) return previous;
      if (!response.items) return { ...previous, error: response.error ?? 'Unable to load more inventory items.' };
      return { request, items: [...(previous.items ?? []), ...response.items], nextCursor: response.nextCursor };
    });
    if (response.items?.length) setScrolledToEnd(false);
    setCursorLoading(loading => loading === cursor ? undefined : loading);
  };

  const showArrow = current?.nextCursor || ((current?.items?.length ?? 0) > 10 && !scrolledToEnd);

  return (
    <div className="space-y-2" onBlur={event => {
      // Some browsers blur the search field without moving focus to the clicked result.
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        event.stopPropagation();
        searchInput.current?.focus();
        setOpen(false);
      }
    }}>
      <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-4">
        <div ref={picker} className="pos-labor-picker col-span-2 min-w-0">
          <label className="block" htmlFor="pos-labor-search">Search Inventory {tab.label}</label>
          <div className="relative">
            <input ref={searchInput} id="pos-labor-search" className={`${input} pos-labor-search`} type="search" placeholder="Search by name or description"
              value={search} aria-controls={open ? 'pos-labor-results' : undefined}
              onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => {
                setSearch(event.target.value);
                setScrolledToEnd(false);
                list.current?.scrollTo({ top: 0 });
                setOpen(true);
              }} />
            <div className="pos-labor-search-actions">
              <button type="button" className={iconButton}
                aria-expanded={open} aria-controls={open ? 'pos-labor-results' : undefined}
                aria-label={open ? `Hide ${tab.singular.toLowerCase()} options` : `Show ${tab.singular.toLowerCase()} options`} onClick={() => {
                  setScrolledToEnd(false);
                  setOpen(value => !value);
                }}><ChevronDown size={18} className={open ? 'rotate-180' : ''} /></button>
              <button type="button" className={`${iconButton} disabled:opacity-40`} aria-label={`Clear ${tab.singular.toLowerCase()} search`}
                disabled={!search} onClick={() => {
                  setSearch('');
                  setScrolledToEnd(false);
                  list.current?.scrollTo({ top: 0 });
                  searchInput.current?.focus();
                  setOpen(true);
                }}><X size={17} /></button>
            </div>
          </div>
          {open && <div id="pos-labor-results" className="pos-labor-dropdown overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
            {!current ? <p role="status" className="px-3 py-2 text-slate-500">Searching…</p>
              : !current.items?.length && !current.error ? <p className="px-3 py-2 text-slate-500">No matching inventory items.</p>
                : <ul ref={list} aria-label={`${tab.singular} results`} className="pos-labor-results"
                  onScroll={event => {
                    const element = event.currentTarget;
                    const atEnd = element.scrollTop + element.clientHeight >= element.scrollHeight - 2;
                    setScrolledToEnd(atEnd);
                    if (atEnd && !current.error) void loadMore();
                  }}>
                  {current.items?.map(result => <li key={result.id}>
                    <button type="button" title={result.name}
                      className="pos-labor-option block w-full truncate border-b border-slate-100 px-3 text-left hover:bg-orange-50 focus-visible:bg-orange-50"
                      onClick={() => { setOpen(false); onSelect(result); }}>{result.name}</button>
                  </li>)}
                </ul>}
            {current?.error && <p role="alert" className="px-3 py-2 text-red-700">{current.error}</p>}
            {showArrow && <button type="button" aria-label={`Show more ${tab.singular.toLowerCase()} items`}
              className="flex w-full justify-center border-t border-slate-100 bg-orange-50 py-1 text-orange-800 hover:bg-orange-100"
              disabled={Boolean(cursorLoading)} onClick={() => {
                const element = list.current;
                if (element && element.scrollTop + element.clientHeight < element.scrollHeight - 2) {
                  element.scrollBy({ top: element.clientHeight, behavior: 'smooth' });
                } else {
                  void loadMore();
                }
              }}><ChevronDown size={16} /></button>}
          </div>}
        </div>
        {inventoryLevels(kind).map(level => {
          const options = (hierarchy[level] ?? []).filter(row => matchesParents(level, row));
          const label = level[0].toUpperCase() + level.slice(1);
          const id = `pos-inventory-filter-${level}`;
          return <div key={level} className="min-w-0">
            <label className="block" htmlFor={id}>{label}</label>
            <select id={id} className={input} onFocus={() => setOpen(false)} value={filters[`${level}Id`] ?? ''} onChange={event => chooseFilter(level, event.target.value)}
              disabled={!options.length}>
              <option value="">All {level === 'category' ? 'categories' : level === 'subcategory' ? 'subcategories' : `${level}s`}</option>
              {options.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
            </select>
          </div>;
        })}
      </div>
      {hierarchyError && <p role="alert" className="text-red-800">Inventory filters could not load.</p>}
    </div>
  );
}
const defaultUnits = (labor: LaborItem, profile?: NonNullable<LaborItem['pricingProfiles']>[number]) =>
  String(profile?.unit === 'hours' || profile?.strategy === 'hourly_passthrough'
    ? profile.defaultEstimatedHours ?? profile.includedUnits ?? labor.estimatedHours ?? 1
    : profile?.includedUnits || 1);

export function ItemEditor({ item, canImport, error, onSave, onClose }: {
  item?: SaleItem; canImport: boolean; error: string; onSave: (item: SaleItem) => void; onClose: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [price, setPrice] = useState(item ? (item.cents / 100).toFixed(2) : '');
  const [kind, setKind] = useState<HierarchyItemType>('labor');
  const [source, setSource] = useState<SaleItemSource | undefined>(() => item ? saleItemSource(item) : 'custom');
  const [labor, setLabor] = useState<LaborItem>();
  const [pricing, setPricing] = useState('');
  const [units, setUnits] = useState('1');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const profiles = labor?.pricingProfiles ?? [];
  const flatRates = labor?.flatRates ?? [];
  const profile = profiles.find(option => `profile:${option.id}` === pricing);
  const rate = flatRates.find(option => `flat:${option.id}` === pricing);
  const unitLabel = profile?.strategy === 'hourly_passthrough' || profile?.unit === 'hours' ? 'Hours'
    : profile?.unit === 'sqft' ? 'Size (sq ft)' : profile?.unit === 'lnft' ? 'Size (linear ft)' : 'Count';
  const importedPrice = profile ? clientPrice(profile, Number(units || 0), quantities) + laborMaterialSubtotal(labor?.materialEntries) : rate?.rate;
  const cents = toCents(importedPrice ?? Number(price));
  const valid = title.trim() && (importedPrice !== undefined || price !== '') && Number.isSafeInteger(cents) && cents >= 0;

  const selectLabor = (selected: LaborItem) => {
    setLabor(selected);
    setTitle(selected.name);
    setDescription(selected.description);
    setPrice('');
    const preferred = selected.pricingProfiles?.find(option => option.isDefault) ?? selected.pricingProfiles?.[0];
    setPricing(preferred ? `profile:${preferred.id}` : selected.flatRates?.[0] ? `flat:${selected.flatRates[0].id}` : '');
    setUnits(defaultUnits(selected, preferred));
    setQuantities({});
  };

  const selectInventory = (selected: InventorySelection) => {
    setSource(selected.kind);
    if (selected.kind === 'labor') {
      selectLabor(selected.labor);
      return;
    }
    setLabor(undefined);
    setPricing('');
    setTitle(selected.name);
    setDescription(selected.description);
    setPrice(Number.isFinite(selected.price) ? (toCents(selected.price) / 100).toFixed(2) : '');
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (valid) onSave({
      id: item?.id ?? crypto.randomUUID(),
      title: title.trim(),
      description: description.trim(),
      cents,
      source,
    });
  };

  return (
    <Dialog title={item ? 'Edit sale item' : 'Add sale item'} onClose={onClose}>
      <form onSubmit={save} className="space-y-4 text-sm font-medium">
        {canImport && <>
          <div role="group" aria-label="Inventory type" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {inventoryTabs.map(tab => <button key={tab.kind} type="button" aria-pressed={kind === tab.kind}
              className={`rounded-lg border px-2 py-2 font-semibold focus-visible:outline-orange-600 ${tab.color}`}
              onClick={() => setKind(tab.kind)}>{tab.label}</button>)}
          </div>
          {(!labor || kind !== 'labor') && <InventoryDropdown key={kind} kind={kind} onSelect={selectInventory} />}
        </>}
        {labor && <div className="space-y-3 rounded-xl bg-orange-50 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold text-orange-900">{labor.name}</p>
            <button type="button" className={iconButton} aria-label="Clear labor selection" onClick={() => {
              setLabor(undefined); setPricing('');
              setPrice(importedPrice === undefined ? '' : (toCents(importedPrice) / 100).toFixed(2));
            }}><X size={16} /></button>
          </div>
          {(profiles.length > 0 || flatRates.length > 0) && <label className="block">Client pricing
            <select className={input} value={pricing} onChange={event => {
              const value = event.target.value;
              setPricing(value);
              setUnits(defaultUnits(labor, profiles.find(option => `profile:${option.id}` === value)));
              setQuantities({});
            }}>
              {profiles.map(option => <option key={option.id} value={`profile:${option.id}`}>{option.name}</option>)}
              {flatRates.map(option => <option key={option.id} value={`flat:${option.id}`}>{option.name} · Flat rate</option>)}
              <option value="">Enter a price</option>
            </select>
          </label>}
          {profile && profile.strategy !== 'flat' && <label className="block">{unitLabel}
            <input className={input} type="number" min="0" step="any" value={units} onChange={event => setUnits(event.target.value)} />
          </label>}
          {profile?.additionalCharges?.map(charge => <label className="block" key={charge.id}>
            {charge.name}{charge.unit ? ` (${charge.unit})` : ''} · Optional
            <input className={input} type="number" min="0" step="any" placeholder="0" value={quantities[charge.id] ?? ''}
              onChange={event => setQuantities({ ...quantities, [charge.id]: event.target.value })} />
          </label>)}
        </div>}
        <label className="block">Title
          <input className={input} required maxLength={160} value={title} onChange={event => setTitle(event.target.value)} />
        </label>
        <label className="block">Price (USD)
          <input className={input} required type="number" min="0" step="0.01"
            readOnly={importedPrice !== undefined} value={importedPrice === undefined ? price : (cents / 100).toFixed(2)}
            onChange={event => setPrice(event.target.value)} />
        </label>
        <label className="block">Description <span className="font-normal text-slate-500">(optional)</span>
          <textarea className={input} rows={2} maxLength={500} value={description} onChange={event => setDescription(event.target.value)} />
        </label>
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <button className={`${primary} w-full`} disabled={!valid}>Save item</button>
      </form>
    </Dialog>
  );
}

export function SettingsEditor({ settings, error, onSave, onClose }: {
  settings: RegisterSettings; error: string; onSave: (settings: RegisterSettings) => void; onClose: () => void;
}) {
  const [receipt, setReceipt] = useState(settings.receipt ?? defaultReceiptSettings);
  const [rate, setRate] = useState(String(settings.taxRate));
  const [productSalesPercentage, setProductSalesPercentage] = useState(settings.productSalesPercentage?.toString() ?? '');
  const [charges, setCharges] = useState(settings.charges.map(charge => ({ ...charge, amount: (charge.cents / 100).toFixed(2) })));
  const patch = (id: string, fields: Partial<Charge & { amount: string }>) =>
    setCharges(current => current.map(charge => charge.id === id ? { ...charge, ...fields } : charge));
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (charges.some(charge => !charge.name.trim())) return;
    onSave({
      receipt,
      taxRate: Number(rate),
      productSalesPercentage: productSalesPercentage === '' ? undefined : Number(productSalesPercentage),
      charges: charges.map(({ id, name, amount }) => ({ id, name: name.trim(), cents: toCents(Number(amount)) })),
    });
  };
  return (
    <Dialog title="Register settings" onClose={onClose}>
      <form onSubmit={save} className="space-y-4 text-sm font-medium">
        <label className="block">Sales tax (%)
          <input className={input} type="number" required min="0" max="100" step="0.001" value={rate}
            onChange={event => setRate(event.target.value)} />
        </label>
        <label className="block">Product Sales Percentage (%) <span className="font-normal text-slate-500">(optional)</span>
          <input className={input} type="number" min="0" step="any" value={productSalesPercentage}
            aria-describedby="pos-product-sales-help"
            onChange={event => setProductSalesPercentage(event.target.value)} />
        </label>
        <p id="pos-product-sales-help" className="text-slate-600">Applies to inventory products and custom POS items. You can turn it off for individual items in Current Order.</p>
        <fieldset className="space-y-3">
          <legend className="font-semibold">Additional charges</legend>
          <p className="text-slate-600">These charges apply once per sale and are included in the taxable subtotal.</p>
          {charges.map((charge, index) => <div className="flex items-end gap-2" key={charge.id}>
            <label className="min-w-0 flex-1">Charge name
              <input className={input} required maxLength={80} value={charge.name} onChange={event => patch(charge.id, { name: event.target.value })} />
            </label>
            <label className="w-24 shrink-0">Amount ($)
              <input className={input} required type="number" min="0" max="9999999" step="0.01" value={charge.amount}
                onChange={event => patch(charge.id, { amount: event.target.value })} />
            </label>
            <button type="button" className={iconButton} aria-label={`Remove charge ${index + 1}`}
              onClick={() => setCharges(current => current.filter(row => row.id !== charge.id))}><X size={16} /></button>
          </div>)}
          <button type="button" className="secondary inline-flex items-center gap-2"
            onClick={() => setCharges(current => [...current, { id: crypto.randomUUID(), name: '', cents: 0, amount: '' }])}>
            <Plus size={16} /> Add charge
          </button>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Receipt printing</legend>
          <label className="block">Receipt paper
            <select className={input} value={receipt.paper}
              onChange={event => setReceipt({ ...receipt, paper: event.target.value as ReceiptSettings['paper'] })}>
              {Object.entries(receiptPapers).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {(receipt.paper === '58mm' || receipt.paper === '80mm') && <label className="block">
            Printed section spacing
            <select className={input} value={receipt.sectionSpacing ?? 'standard'}
              onChange={event => setReceipt({ ...receipt, sectionSpacing: event.target.value as ReceiptSettings['sectionSpacing'] })}>
              {Object.entries(receiptSectionSpacings).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>}
          <p className="font-normal text-slate-600">
            In the print dialog, match the paper size and use portrait, 100% scale, and none or minimum margins.
            Turn off browser headers and footers.
          </p>
          {([
            ['showLogo', 'Include company logo'],
            ['showPayment', 'Include payment details'],
            ['showInvoiceQr', 'Include QR code when the invoice has a customer link'],
          ] as const).map(([field, label]) => (
            <label key={field} className="flex items-center gap-2">
              <input type="checkbox" checked={receipt[field]}
                onChange={event => setReceipt({ ...receipt, [field]: event.target.checked })} />
              {label}
            </label>
          ))}
        </fieldset>
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <button className={`${primary} w-full`}>Save settings</button>
      </form>
    </Dialog>
  );
}

export function CheckoutEditor({ mode, total, error, onClose, onSubmit }: {
  mode: CheckoutMode; total: number; error: string; onClose: () => void;
  onSubmit: (name: string, email: string, phone: string, method: string, notes: string) => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailInvalid, setEmailInvalid] = useState(false);
  const emailErrorId = useId();
  const [phone, setPhone] = useState('');
  const [method, setMethod] = useState(mode === 'terminal' ? 'Square' : 'Cash');
  const [notes, setNotes] = useState('');
  const [received, setReceived] = useState(false);
  const saving = mode === 'save';
  const terminal = mode === 'terminal';
  const heading = saving ? 'Save Transaction' : terminal ? 'Square / Toast sale' : 'Manual payment';
  return (
    <Dialog title={heading} onClose={onClose}>
      <form className="space-y-4 text-sm font-medium" onSubmit={event => {
        event.preventDefault();
        if (saving || received) onSubmit(name.trim() || 'Walk-in customer', email.trim(), customerPhoneDigits(phone), method, notes.trim());
      }}>
        <div className="flex justify-between rounded-xl bg-orange-50 p-4 text-lg font-bold text-orange-900">
          <span>Order total</span><span>{money(total)}</span>
        </div>
        <label className="block">Customer name (optional)
          <input className={input} maxLength={160} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label className="block">Customer email (optional)
          <input className={input} type="email" autoComplete="email" pattern={customerEmailPattern}
            maxLength={254} value={email} aria-invalid={emailInvalid || undefined}
            aria-describedby={emailInvalid ? emailErrorId : undefined}
            onBlur={event => setEmailInvalid(!event.currentTarget.validity.valid)}
            onInvalid={event => {
              event.preventDefault();
              setEmailInvalid(true);
              event.currentTarget.focus();
            }}
            onChange={event => {
              setEmail(event.target.value);
              if (emailInvalid) setEmailInvalid(!event.target.validity.valid);
            }} />
        </label>
        {emailInvalid && <p id={emailErrorId} role="alert" className="text-red-800">Enter a valid email address.</p>}
        <label className="block">Customer phone (optional)
          <input className={input} type="tel" inputMode="numeric" autoComplete="tel" pattern={saving ? undefined : '[0-9]+'} value={phone}
            onChange={event => setPhone(saving
              ? formatPhoneNumber(event.target.value)
              : customerPhoneDigits(event.target.value).slice(0, 40))} />
        </label>
        {!saving && <>
          <label className="block">{terminal ? 'Terminal' : 'Payment method'}
            <select className={input} value={method} onChange={event => { setMethod(event.target.value); setReceived(false); }}>
              {(terminal ? ['Square', 'Toast'] : ['Cash', 'Card', 'Check', 'Zelle', 'Other']).map(option =>
                <option key={option}>{option}</option>)}
            </select>
          </label>
          {terminal && <p className="rounded-lg bg-orange-50 p-3 text-orange-900">
            Charge {money(total)} on your {method} terminal, then confirm the payment here.
          </p>}
          <label className="block">{terminal ? 'Transaction reference (optional)' : 'Notes (optional)'}
            <input className={input} maxLength={300} value={notes} onChange={event => setNotes(event.target.value)} />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" required className="size-4 accent-orange-600" checked={received}
              onChange={event => setReceived(event.target.checked)} /> I received {money(total)} for this sale
          </label>
        </>}
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <button className={`${primary} w-full`} disabled={!saving && !received}>
          {saving ? 'Save Transaction' : 'Record payment'}
        </button>
      </form>
    </Dialog>
  );
}
