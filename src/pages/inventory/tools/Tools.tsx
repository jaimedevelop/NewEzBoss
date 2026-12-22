import { useResumeInventory } from '../inventoryDraft';
import { useInventoryDeletion } from '../useInventoryDeletion';
import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wrench, Plus } from 'lucide-react';
import VariableHeader from '../../../mainComponents/ui/VariableHeader';
import ToolsSearchFilter from './components/ToolSearchFilter';
import ToolTable from './components/ToolsTable';
import ToolModal from './components/toolModal/ToolModal';
import { deleteToolItem, getToolsPage, type ToolItem, type ToolFilters } from '../../../services/inventory/tools';
import { useIsMobile } from '../../../mobile/inventory/useIsMobile';
import MobilePageHeader from '../../../mobile/inventory/MobilePageHeader';
import MobileSearchBar from '../../../mobile/inventory/MobileSearchBar';
import MobileFilterSheet from '../../../mobile/inventory/MobileFilterSheet';
import ToolsMobileFilter from '../../../mobile/inventory/filters/ToolsMobileFilter';
import MobileCardList from '../../../mobile/inventory/MobileCardList';
import MobileItemCard, { type CardField, type CardBadge } from '../../../mobile/inventory/MobileItemCard';

const matchesAllWords = (tool: ToolItem, term: string): boolean => {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [
    tool.name, tool.description,
    tool.tradeName,
    tool.sectionName,
    tool.categoryName,
    tool.subcategoryName,
    tool.brand
  ]
    .map(v => v ?? '')
    .join(' ')
    .toLowerCase();
  return words.every(word => haystack.includes(word));
};

const Tools: React.FC = () => {
  const isMobile = useIsMobile();
  const navigate = useNavigate();

  const [tools, setTools] = useState<ToolItem[]>([]);
  const { hidden, deleteItem } = useInventoryDeletion('tools', deleteToolItem);
  const visibleTools = useMemo(() => tools.filter(item => !item.id || !hidden.has(item.id)), [tools, hidden]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTool, setSelectedTool] = useState<ToolItem | null>(null);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'view'>('create');
  const [modalTitle, setModalTitle] = useState<string | undefined>(undefined);
  useResumeInventory<ToolItem>('tool', (item, title) => {
    setSelectedTool(item);
    setModalMode(item?.id ? 'edit' : 'create');
    setModalTitle(title);
    setIsModalOpen(true);
  });


  const [filterState, setFilterState] = useState({
    searchTerm: '',
    tradeFilter: '',
    sectionFilter: '',
    categoryFilter: '',
    subcategoryFilter: '',
    statusFilter: '',
    sortBy: 'name'
  });

  const [dataRefreshTrigger, setDataRefreshTrigger] = useState(0);
  const [reloadTrigger, setReloadTrigger] = useState(0);
  const [pageCursors, setPageCursors] = useState<(string | undefined)[]>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);

  const [mobileSearchTerm, setMobileSearchTerm] = useState('');
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);

  const handleToolsChange = useCallback((t: ToolItem[]) => setTools(t), []);
  const handleLoadingChange = useCallback((v: boolean) => setLoading(v), []);
  const handleErrorChange = useCallback((v: string | null) => setError(v), []);
  const handleFilterChange = useCallback((s: typeof filterState) => {
    setPageCursors([undefined]);
    setNextCursor(null);
    setFilterState(s);
  }, []);
  const handleCategoryUpdate = () => setReloadTrigger(prev => prev + 1);

  const handleAddTool = () => { setSelectedTool(null); setModalMode('create'); setModalTitle(undefined); setIsModalOpen(true); };
  const handleEditTool = (tool: ToolItem) => { setSelectedTool(tool); setModalMode('edit'); setModalTitle(undefined); setIsModalOpen(true); };
  const handleViewTool = (tool: ToolItem) => { setSelectedTool(tool); setModalMode('view'); setModalTitle(undefined); setIsModalOpen(true); };

  const handleDuplicateTool = (tool: ToolItem) => {
    const getUniqueName = (name: string) => {
      const match = name.match(/^(.*?)\s*\((\d+)\)$/);
      return match ? `${match[1]} (${parseInt(match[2]) + 1})` : `${name} (1)`;
    };
    setSelectedTool({ ...tool, id: undefined, name: getUniqueName(tool.name), purchaseDate: new Date().toISOString().split('T')[0] });
    setModalMode('create');
    setModalTitle('Duplicate Tool');
    setIsModalOpen(true);
  };

  const handleDeleteTool = (toolId: string) => deleteItem(toolId, 'tool');

  const handleModalSave = () => { setIsModalOpen(false); setSelectedTool(null); setModalTitle(undefined); setPageCursors([undefined]); setNextCursor(null); setDataRefreshTrigger(prev => prev + 1); };
  const handleModalClose = () => { setIsModalOpen(false); setSelectedTool(null); setModalTitle(undefined); };
  const handleRetry = () => { setError(null); setLoading(true); setDataRefreshTrigger(prev => prev + 1); };

  const activeFilterCount = useMemo(() => [
    filterState.tradeFilter, filterState.sectionFilter, filterState.categoryFilter,
    filterState.subcategoryFilter, filterState.statusFilter
  ].filter(Boolean).length, [filterState]);

  useEffect(() => {
    if (isMobile) return;
    let active = true;
    setLoading(true);
    setError(null);
    const filters: ToolFilters = {
      tradeId: filterState.tradeFilter || undefined,
      sectionId: filterState.sectionFilter || undefined,
      categoryId: filterState.categoryFilter || undefined,
      subcategoryId: filterState.subcategoryFilter || undefined,
      status: filterState.statusFilter || undefined,
      searchTerm: filterState.searchTerm,
      sortBy: filterState.sortBy as ToolFilters['sortBy'],
      sortOrder: 'asc',
    };
    getToolsPage(filters, pageCursors.slice(-1)[0]).then(result => {
      if (!active) return;
      if (result.success && result.data) {
        setTools(result.data.items);
        setNextCursor(result.data.nextCursor);
        setTotalCount(result.data.totalCount);
      } else {
        setTools([]);
        setError(result.error || 'Failed to load tools');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [isMobile, filterState, pageCursors, dataRefreshTrigger]);

  const getStatusBadge = (tool: ToolItem): CardBadge => {
    const s = (tool.status || '').toLowerCase();
    if (s === 'available') return { label: 'Available', color: 'green' };
    if (s === 'in use') return { label: 'In Use', color: 'orange' };
    if (s === 'maintenance') return { label: 'Maintenance', color: 'yellow' };
    return { label: tool.status || 'Unknown', color: 'gray' };
  };

  const getCardFields = (tool: ToolItem): CardField[] => [
    { label: 'Trade', value: tool.tradeName || '—' },
    { label: 'Category', value: tool.categoryName || '—' },
    { label: 'Value', value: tool.minimumCustomerCharge ? `$${tool.minimumCustomerCharge.toFixed(2)}` : '—', valueColor: 'orange' },
    { label: 'Location', value: tool.location || '—' }
  ];

  const mobileTools = useMemo(() => {
    if (!mobileSearchTerm) return visibleTools;
    return visibleTools.filter(t => matchesAllWords(t, mobileSearchTerm));
  }, [visibleTools, mobileSearchTerm]);

  // ── Mobile layout ──────────────────────────────────────────────
  if (isMobile) {
    return (
      <div className="min-h-screen bg-gray-50">
        <MobilePageHeader
          title="Tools"
          itemCount={mobileTools.length}
          onAdd={handleAddTool}
          onBack={() => navigate('/inventory')}
        />

        <MobileSearchBar
          value={mobileSearchTerm}
          onChange={setMobileSearchTerm}
          onOpenFilters={() => setIsFilterSheetOpen(true)}
          activeFilterCount={activeFilterCount}
          placeholder="Search tools..."
        />

        <MobileCardList
          loading={loading}
          error={error}
          isEmpty={!loading && mobileTools.length === 0}
          emptyMessage="No tools found"
          emptySubMessage="Try adjusting your filters or add a tool."
          onRetry={handleRetry}
        >
          {mobileTools.map(tool => (
            <MobileItemCard
              onDelete={handleDeleteTool}
              key={tool.id}
              id={tool.id!}
              title={tool.name}
              subtitle={tool.description}
              imageUrl={tool.imageUrl}
              badge={getStatusBadge(tool)}
              fields={getCardFields(tool)}
              onView={id => navigate(`/tools/${id}/detail`)}
            />
          ))}
        </MobileCardList>

        {/* Hidden filter — mounted immediately so data loads on page open */}
        <div className="sr-only">
          <ToolsSearchFilter
            filterState={filterState}
            onFilterChange={handleFilterChange}
            dataRefreshTrigger={dataRefreshTrigger + reloadTrigger}
            onToolsChange={handleToolsChange}
            onLoadingChange={handleLoadingChange}
            onErrorChange={handleErrorChange}
            onCategoryUpdated={handleCategoryUpdate}
          />
        </div>

        <MobileFilterSheet
          isOpen={isFilterSheetOpen}
          onClose={() => setIsFilterSheetOpen(false)}
          onClear={() => handleFilterChange({ searchTerm: '', tradeFilter: '', sectionFilter: '', categoryFilter: '', subcategoryFilter: '', statusFilter: '', sortBy: 'name' })}
          activeFilterCount={activeFilterCount}
        >
          <ToolsMobileFilter filterState={filterState} onFilterChange={handleFilterChange} />
        </MobileFilterSheet>

        <ToolModal
          isOpen={isModalOpen}
          onClose={handleModalClose}
          onSave={handleModalSave}
          tool={selectedTool}
          mode={modalMode}
          title={modalTitle}
        />
      </div>
    );
  }

  // ── Desktop layout (unchanged) ─────────────────────────────────
  if (error && !loading) {
    return (
      <div className="space-y-8">
        <VariableHeader
          title="Tool Management"
          subtitle="Track tools and equipment inventory across your projects."
          Icon={Wrench}
          color="blue"
          onBack={() => navigate('/inventory')}
          rightAction={{ capability: "write:inventory", label: 'Add Tool', onClick: handleAddTool, Icon: Plus }}
        />
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 text-center">
          <div className="text-red-600 mb-4">
            <svg className="h-12 w-12 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-lg font-medium text-gray-900 mb-2">Error Loading Tools</h3>
          <p className="text-gray-500 mb-4">{error}</p>
          <button onClick={handleRetry} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <VariableHeader
        title="Tool Management"
        subtitle="Track tools and equipment inventory across your projects."
        Icon={Wrench}
        color="blue"
        onBack={() => navigate('/inventory')}
        rightAction={{ capability: "write:inventory", label: 'Add Tool', onClick: handleAddTool, Icon: Plus }}
      />
      <ToolsSearchFilter
        filterState={filterState}
        onFilterChange={handleFilterChange}
        dataRefreshTrigger={dataRefreshTrigger + reloadTrigger}
        onToolsChange={handleToolsChange}
        onLoadingChange={handleLoadingChange}
        onErrorChange={handleErrorChange}
        onCategoryUpdated={handleCategoryUpdate}
        desktopPagination
      />
      <ToolTable
        tools={visibleTools}
        onEditTool={handleEditTool}
        onDeleteTool={handleDeleteTool}
        onViewTool={handleViewTool}
        onDuplicateTool={handleDuplicateTool}
        loading={loading}
        totalCount={Math.max(0, totalCount - (tools.length - visibleTools.length))}
        pageNumber={pageCursors.length}
        hasPrevious={pageCursors.length > 1}
        hasMore={!!nextCursor}
        onPrevious={() => setPageCursors(prev => prev.slice(0, -1))}
        onNext={() => nextCursor && setPageCursors(prev => [...prev, nextCursor])}
      />
      <ToolModal
        isOpen={isModalOpen}
        onClose={handleModalClose}
        onSave={handleModalSave}
        tool={selectedTool}
        mode={modalMode}
        title={modalTitle}
      />
    </div>
  );
};

export default Tools;
