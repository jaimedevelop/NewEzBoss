import { useResumeInventory } from '../inventoryDraft';
import { laborMaterialSubtotal } from '../../../services/inventory/labor/materialPricing';
import { buildClientPricingPreview } from './components/clientPricingPreview';
import { useInventoryDeletion } from '../useInventoryDeletion';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutTemplate, Briefcase, Plus } from 'lucide-react';
import VariableHeader from '../../../mainComponents/ui/VariableHeader';
import { useAuthContext } from '../../../contexts/AuthContext';
import { getLaborItems, getLaborItemsPage, deleteLaborItem, type LaborItem } from '../../../services/inventory/labor';
import LaborFilter, { type LaborFilterState } from './components/LaborFilter';
import { LaborTable } from './components/LaborTable';
import { LaborCreationModal } from './components/LaborCreationModal';
import { Alert } from '../../../mainComponents/ui/Alert';
import ClientPricingTemplates from './components/ClientPricingTemplates';
import { useIsMobile } from '../../../mobile/inventory/useIsMobile';
import MobilePageHeader from '../../../mobile/inventory/MobilePageHeader';
import MobileSearchBar from '../../../mobile/inventory/MobileSearchBar';
import MobileFilterSheet from '../../../mobile/inventory/MobileFilterSheet';
import LaborMobileFilter from '../../../mobile/inventory/filters/LaborMobileFilter';
import MobileCardList from '../../../mobile/inventory/MobileCardList';
import MobileItemCard, { type CardField, type CardBadge } from '../../../mobile/inventory/MobileItemCard';

const matchesAllWords = (item: LaborItem, term: string): boolean => {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [item.name, item.description, item.tradeName, item.sectionName, item.categoryName]
    .map(v => v ?? '')
    .join(' ')
    .toLowerCase();
  return words.every(word => haystack.includes(word));
};

export const Labor: React.FC = () => {
  const [missingTask, setMissingTask] = useState(false);
  const { currentUser, canPerform } = useAuthContext();
  const isMobile = useIsMobile();
  const navigate = useNavigate();

  const [reloadTrigger, setReloadTrigger] = useState(0);
  const [items, setItems] = useState<LaborItem[]>([]);
  const { hidden, deleteItem } = useInventoryDeletion('labor', deleteLaborItem);
  const visibleItems = useMemo(() => items.filter(item => !item.id || !hidden.has(item.id)), [items, hidden]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<LaborItem | null>(null);
  const [viewOnly, setViewOnly] = useState(false);
  useResumeInventory<LaborItem>('labor', (item) => {
    setEditingItem(item);
    setViewOnly(false);
    setShowModal(true);
  });


  const [showClientPricingTemplates, setShowClientPricingTemplates] = useState(false);

  const [filterState, setFilterState] = useState<LaborFilterState>({
    searchTerm: '',
    tradeId: '',
    sectionId: '',
    categoryId: '',
    tier: '',
    sortBy: 'name'
  });
  const [pageCursors, setPageCursors] = useState<(string | undefined)[]>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);

  const [mobileSearchTerm, setMobileSearchTerm] = useState('');
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);

  const resetPage = useCallback(() => {
    setPageCursors([undefined]);
    setNextCursor(null);
  }, []);
  const handleFilterChange = useCallback((s: LaborFilterState) => {
    resetPage();
    setFilterState(s);
  }, [resetPage]);
  const handleCategoryUpdate = () => {
    resetPage();
    setReloadTrigger(prev => prev + 1);
  };

  useEffect(() => {
    if (!isMobile) return;
    let active = true;
    const load = async () => {
      if (!currentUser?.uid) { setLoading(false); return; }
      setLoading(true);
      setError(null);
      try {
        const result = await getLaborItems(currentUser.uid, {
          tradeId: filterState.tradeId || undefined,
          sectionId: filterState.sectionId || undefined,
          categoryId: filterState.categoryId || undefined,
          searchTerm: filterState.searchTerm || undefined,
          tier: filterState.tier || undefined
        });
        if (!active) return;
        if (result.success && result.data) {
          setItems(result.data);
        } else {
          setError(result.error || 'Failed to load labor items');
          setItems([]);
        }
      } catch {
        if (!active) return;
        setError('An error occurred while loading labor items');
        setItems([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [currentUser?.uid, filterState, reloadTrigger, isMobile]);

  useEffect(() => {
    if (isMobile) return;
    let active = true;
    const load = async () => {
      if (!currentUser?.uid) { if (active) setLoading(false); return; }
      setLoading(true);
      setError(null);
      const result = await getLaborItemsPage({
        missingTask,
        tradeId: filterState.tradeId || undefined,
        sectionId: filterState.sectionId || undefined,
        categoryId: filterState.categoryId || undefined,
        searchTerm: filterState.searchTerm || undefined,
        tier: filterState.tier || undefined,
        sortBy: filterState.sortBy as 'name' | 'tradeName' | 'sectionName' | 'categoryName' | 'createdAt',
      }, pageCursors[pageCursors.length - 1]);
      if (!active) return;
      if (result.success && result.data) {
        if (missingTask && !result.data.items.length && pageCursors.length > 1) {
          setPageCursors(cursors => cursors.slice(0, -1));
          return;
        }
        setItems(result.data.items);
        setNextCursor(result.data.nextCursor);
        setTotalCount(result.data.totalCount);
      } else {
        setItems([]);
        setError(result.error || 'Failed to load labor items');
      }
      setLoading(false);
    };
    load();
    return () => { active = false; };
  }, [currentUser?.uid, filterState, reloadTrigger, isMobile, pageCursors, missingTask]);

  const getSortedItems = (items: LaborItem[]): LaborItem[] => {
    const sorted = [...items];
    switch (filterState.sortBy) {
      case 'name': return sorted.sort((a, b) => a.name.localeCompare(b.name));
      case 'tradeName': return sorted.sort((a, b) => (a.tradeName || '').localeCompare(b.tradeName || ''));
      case 'sectionName': return sorted.sort((a, b) => (a.sectionName || '').localeCompare(b.sectionName || ''));
      case 'categoryName': return sorted.sort((a, b) => (a.categoryName || '').localeCompare(b.categoryName || ''));
      case 'createdAt': return sorted.sort((a, b) => {
        const aD = a.createdAt ? new Date(a.createdAt as any).getTime() : 0;
        const bD = b.createdAt ? new Date(b.createdAt as any).getTime() : 0;
        return bD - aD;
      });
      default: return sorted;
    }
  };

  const displayItems = isMobile ? getSortedItems(visibleItems) : visibleItems;

  const handleAddNew = () => { setEditingItem(null); setViewOnly(false); setShowModal(true); };
  const handleView = (item: LaborItem) => { setEditingItem(item); setViewOnly(true); setShowModal(true); };
  const handleEdit = (item: LaborItem) => { setEditingItem(item); setViewOnly(false); setShowModal(true); };

  const handleDuplicate = (item: LaborItem) => {
    const baseMatch = item.name.match(/^(.+?)(?:\s*\((\d+)\))?$/);
    const base = baseMatch ? baseMatch[1].trim() : item.name;
    const nums = items
      .filter(i => { const m = i.name.match(/^(.+?)(?:\s*\((\d+)\))?$/); return m ? m[1].trim() === base : false; })
      .map(i => { const m = i.name.match(/\((\d+)\)$/); return m ? parseInt(m[1], 10) : 0; })
      .filter(n => n > 0);
    const next = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    setEditingItem({ ...item, id: undefined, name: `${base} (${next})`, createdAt: undefined, updatedAt: undefined });
    setViewOnly(false);
    setShowModal(true);
  };

  const handleDelete = (itemId: string) => deleteItem(itemId, 'labor item');

  const handleSave = (saved: LaborItem) => {
    if (isMobile && editingItem?.id) {
      setItems(items.map(i => i.id === saved.id ? saved : i));
    } else if (isMobile) {
      setItems([...items, saved]);
    }
    if (!isMobile) {
      if (!missingTask) resetPage();
      setReloadTrigger(prev => prev + 1);
    }
    setEditingItem(null);
    setViewOnly(false);
    setError(null);
  };

  const handleCloseModal = () => { setShowModal(false); setEditingItem(null); setViewOnly(false); };

  const activeFilterCount = useMemo(() => [
    filterState.tradeId, filterState.sectionId, filterState.categoryId, filterState.tier
  ].filter(Boolean).length, [filterState]);

  const getTierBadge = (item: LaborItem): CardBadge => {
    const color = item.flatRates?.[0]?.name === 'senior' ? 'blue' : item.flatRates?.[0]?.name === 'junior' ? 'green' : 'gray';
    return { label: item.flatRates?.[0]?.name ? item.flatRates?.[0]?.name.charAt(0).toUpperCase() + item.flatRates?.[0]?.name.slice(1) : 'Standard', color };
  };

  const getCardFields = (item: LaborItem): CardField[] => {
    const profile = item.pricingProfiles?.find(option => option.isDefault) ?? item.pricingProfiles?.[0];
    const flatRate = item.flatRates?.[0]?.rate;
    const hourlyRate = item.hourlyRates?.[0]?.hourlyRate;
    const rate = profile ? buildClientPricingPreview(profile, laborMaterialSubtotal(item.materialEntries))
      : flatRate ? `$${flatRate.toFixed(2)}`
      : hourlyRate ? `$${hourlyRate.toFixed(2)}/hr` : '—';
    return [
      { label: 'Trade', value: item.tradeName || '—' },
      { label: 'Category', value: item.categoryName || '—' },
      { label: profile ? 'Client pricing' : 'Rate', value: rate, valueColor: 'orange' },
      { label: 'Section', value: item.sectionName || '—' }
    ];
  };

  const mobileItems = useMemo(() => {
    return displayItems.filter(item =>
      (!missingTask || !item.tasks?.length || item.tasks.some(task => !task.name?.trim())) &&
      matchesAllWords(item, mobileSearchTerm)
    );
  }, [displayItems, mobileSearchTerm, missingTask]);

  const taskFilter = (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-purple-200 bg-white px-3 text-sm font-medium text-purple-700">
      <input type="checkbox" className="accent-purple-700" checked={missingTask}
        onChange={event => {
          resetPage();
          setMissingTask(event.target.checked);
        }}
      />
      Missing Task
    </label>
  );

  // ── Mobile layout ──────────────────────────────────────────────
  if (isMobile) {
    return (
      <div className="min-h-screen bg-gray-50">
        <MobilePageHeader
          title="Labor"
          itemCount={mobileItems.length}
          onAdd={handleAddNew}
          onBack={() => navigate('/inventory')}
        />

        <MobileSearchBar
          value={mobileSearchTerm}
          onChange={setMobileSearchTerm}
          onOpenFilters={() => setIsFilterSheetOpen(true)}
          activeFilterCount={activeFilterCount}
          placeholder="Search labor items..."
        />

        <div className="flex flex-wrap gap-2 px-4 py-2">
          {taskFilter}
          <button
            type="button"
            onClick={() => setShowClientPricingTemplates(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-purple-200 bg-white px-3 text-sm font-medium text-purple-700"
          >
            <LayoutTemplate className="h-4 w-4" />
            Client Pricing Templates
          </button>
        </div>

        <MobileCardList
          loading={loading}
          error={error}
          isEmpty={!loading && mobileItems.length === 0}
          emptyMessage="No labor items found"
          emptySubMessage="Try adjusting your filters or add a labor item."
          onRetry={() => setReloadTrigger(p => p + 1)}
        >
          {mobileItems.map(item => (
            <MobileItemCard
              onDelete={handleDelete}
              key={item.id}
              id={item.id!}
              title={item.name}
              subtitle={item.description}
              badge={getTierBadge(item)}
              fields={getCardFields(item)}
              onView={id => missingTask && canPerform('write:inventory') ? handleEdit(item) : navigate(`/labor/${id}/detail`)}
            />
          ))}
        </MobileCardList>

        <MobileFilterSheet
          isOpen={isFilterSheetOpen}
          onClose={() => setIsFilterSheetOpen(false)}
          onClear={() => handleFilterChange({ searchTerm: '', tradeId: '', sectionId: '', categoryId: '', tier: '', sortBy: 'name' })}
          activeFilterCount={activeFilterCount}
        >
          <LaborMobileFilter filterState={filterState} onFilterChange={handleFilterChange} />
        </MobileFilterSheet>

        <ClientPricingTemplates
          isOpen={showClientPricingTemplates}
          onClose={() => setShowClientPricingTemplates(false)}
        />

        {showModal && (
          <LaborCreationModal
            editTasks={missingTask && !!editingItem?.id && !viewOnly}
            item={editingItem}
            viewOnly={viewOnly}
            onClose={handleCloseModal}
            onSave={handleSave}
          />
        )}
      </div>
    );
  }

  // ── Desktop layout ─────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <VariableHeader
        title="Labor Management"
        subtitle="Manage flat rates, hourly rates, and task orders for your projects."
        Icon={Briefcase}
        color="purple"
        onBack={() => navigate('/inventory')}
        rightAction={{ capability: "write:inventory", label: 'Add Labor Item', onClick: handleAddNew, Icon: Plus }}
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="space-y-6">
          {error && <Alert type="error" onClose={() => setError(null)}>{error}</Alert>}
          <LaborFilter
            filterState={filterState}
            onFilterChange={handleFilterChange}
            onCategoryUpdated={handleCategoryUpdate}
          />
          {taskFilter}
          <LaborTable
            editTasks={missingTask}
            items={displayItems}
            loading={loading}
            totalCount={Math.max(0, totalCount - (items.length - visibleItems.length))}
            pageNumber={pageCursors.length}
            hasPrevious={pageCursors.length > 1}
            hasMore={Boolean(nextCursor)}
            onPrevious={() => setPageCursors(cursors => cursors.slice(0, -1))}
            onNext={() => nextCursor && setPageCursors(cursors => [...cursors, nextCursor])}
            onView={handleView}
            onEdit={handleEdit}
            onDuplicate={handleDuplicate}
            onDelete={handleDelete}
          />
        </div>
      </div>

      {showModal && (
        <LaborCreationModal
          editTasks={missingTask && !!editingItem?.id && !viewOnly}
          item={editingItem}
          viewOnly={viewOnly}
          onClose={handleCloseModal}
          onSave={handleSave}
        />
      )}
    </div>
  );
};

export default Labor;
