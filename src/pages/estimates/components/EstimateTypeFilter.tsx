import React from 'react';

export type EstimateTypeFilter = 'all' | 'draft' | 'estimate' | 'change-order' | 'invoice' | 'point-of-sale' | 'deleted';

interface EstimateTypeFilterProps {
  activeFilter: EstimateTypeFilter;
  onFilterChange: (filter: EstimateTypeFilter) => void;
  counts?: {
    all: number;
    draft: number;
    estimate: number;
    changeOrder: number;
    invoice: number;
    pointOfSale: number;
    deleted?: number;
  };
}

export const EstimateTypeFilterBar: React.FC<EstimateTypeFilterProps> = ({
  activeFilter,
  onFilterChange,
  counts
}) => {
  const tabs = [
    { id: 'all' as EstimateTypeFilter, label: 'All', count: counts?.all },
    { id: 'draft' as EstimateTypeFilter, label: 'Draft', count: counts?.draft },
    { id: 'estimate' as EstimateTypeFilter, label: 'Estimates', count: counts?.estimate },
    { id: 'change-order' as EstimateTypeFilter, label: 'Change-Orders', count: counts?.changeOrder },
    { id: 'invoice' as EstimateTypeFilter, label: 'Invoices', count: counts?.invoice },
    { id: 'point-of-sale' as EstimateTypeFilter, label: 'Point of Sale', count: counts?.pointOfSale },
    { id: 'deleted' as EstimateTypeFilter, label: 'Recently Deleted', count: counts?.deleted }
  ];

  return (
    <div className="bg-white border-b border-gray-200">
      <div className="flex space-x-1 overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeFilter === tab.id}
            onClick={() => onFilterChange(tab.id)}
            className={`
              whitespace-nowrap px-6 py-3 text-sm font-medium transition-colors relative
              ${activeFilter === tab.id
                ? 'bg-orange-500 text-white border-b-2 border-orange-500'
                : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }
            `}
          >
            <span className="flex items-center gap-2">
              {tab.label}
              {counts && tab.count !== undefined && (
                <span
                  className={`
                    px-2 py-0.5 text-xs rounded-full
                    ${activeFilter === tab.id
                      ? 'bg-white/20 text-white'
                      : 'bg-gray-100 text-gray-600'
                    }
                  `}
                >
                  {tab.count}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
