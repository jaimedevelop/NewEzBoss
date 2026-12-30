import { EzBossLoader } from '../../../../mainComponents/ui/EzBossLoader';
import BusinessActionButton from '../../../../mainComponents/ui/BusinessActionButton';
// src/pages/labor/components/LaborTable.tsx
import React from 'react';
import { Pencil, Trash2, Eye, Copy } from 'lucide-react';
import { LaborItem } from '../../../../services/inventory/labor';
import { ClientPricingCell } from './ClientPricingCell';

interface LaborTableProps {
  items: LaborItem[];
  loading: boolean;
  editTasks?: boolean;
  onView: (item: LaborItem) => void;
  onEdit: (item: LaborItem) => void;
  onDuplicate: (item: LaborItem) => void;
  onDelete: (itemId: string) => void;
  totalCount?: number;
  pageNumber?: number;
  hasPrevious?: boolean;
  hasMore?: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
}

export const LaborTable: React.FC<LaborTableProps> = ({
  items,
  loading,
  editTasks,
  onView,
  onEdit,
  onDuplicate,
  onDelete,
  totalCount = items.length,
  pageNumber = 1,
  hasPrevious = false,
  hasMore = false,
  onPrevious,
  onNext,
}) => {
  const getHierarchyParts = (item: LaborItem): string[] => {
    const parts = [];
    if (item.tradeName) parts.push(item.tradeName);
    if (item.sectionName) parts.push(item.sectionName);
    if (item.categoryName) parts.push(item.categoryName);
    return parts;
  };

  const getHourlyRateInfo = (item: LaborItem): { rate: string; name: string; isEmpty: boolean } => {
    if (!item.hourlyRates || item.hourlyRates.length === 0) {
      return { rate: '-', name: '', isEmpty: true };
    }
    if (item.hourlyRates.length === 1) {
      const rate = item.hourlyRates[0];
      return { rate: `$${rate.hourlyRate.toFixed(2)}/hr`, name: rate.name, isEmpty: false };
    }
    const rates = item.hourlyRates.map(r => r.hourlyRate);
    const min = Math.min(...rates);
    const max = Math.max(...rates);
    return {
      rate: `$${min.toFixed(2)}-$${max.toFixed(2)}/hr`,
      name: `${item.hourlyRates.length} employees`,
      isEmpty: false
    };
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="text-xl font-semibold text-gray-900">Labor Items</h2>
          <p className="text-sm text-gray-600 mt-1">Loading labor items...</p>
        </div>
        <div className="p-8 text-center">
          <EzBossLoader className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-600 mx-auto" />
          <p className="text-gray-500 mt-4">Loading labor items...</p>
        </div>
      </div>
    );
  }

  if (items.length === 0 && !hasPrevious && !hasMore) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <h2 className="text-xl font-semibold text-gray-900">Labor Items</h2>
          <p className="text-sm text-gray-600 mt-1">0 labor items</p>
        </div>
        <div className="p-8 text-center">
          <p className="text-gray-600">No labor items found. Create your first labor item to get started.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100">
        <h2 className="text-xl font-semibold text-gray-900">Labor Items</h2>
        <p className="text-sm text-gray-600 mt-1">
          {totalCount} labor item{totalCount !== 1 ? 's' : ''}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Name
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Hierarchy
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Client Pricing
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Hourly Rate
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Tasks
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Est. Hours
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {items.map((item) => {
              const hierarchyParts = getHierarchyParts(item);
              const hourlyRateInfo = getHourlyRateInfo(item);

              return (
                <tr key={item.id} className="hover:bg-gray-50 transition-colors duration-150">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      {(!item.tasks || item.tasks.length === 0) && (
                        <div
                          className="w-2 h-2 rounded-full bg-black shrink-0"
                          title="No tasks defined"
                        />
                      )}
                      <div>
                        {editTasks ? (
                          <BusinessActionButton capability="write:inventory" type="button"
                            className="text-left text-sm font-medium text-purple-700 underline text-break"
                            onClick={() => onEdit(item)}>
                            {item.name}
                          </BusinessActionButton>
                        ) : <div className="text-sm font-medium text-gray-900 text-break">{item.name}</div>}
                        {item.description && (
                          <div className="text-xs text-gray-400 mt-1 max-w-xs text-break">{item.description}</div>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="px-6 py-4">
                    <div className="text-sm text-gray-900 space-y-1">
                      {hierarchyParts.map((part, index) => (
                        <div
                          key={index}
                          className={`text-xs px-2 py-1 rounded ${index === 0 ? 'bg-blue-100 text-blue-800' :
                              index === 1 ? 'bg-green-100 text-green-800' :
                                'bg-purple-100 text-purple-800'
                            }`}
                        >
                          {part}
                        </div>
                      ))}
                    </div>
                  </td>

                  <td className="px-6 py-4">
                    <ClientPricingCell item={item} />
                  </td>

                  <td className="px-6 py-4">
                    {hourlyRateInfo.isEmpty ? (
                      <div className="text-sm text-gray-400">-</div>
                    ) : (
                      <div className="flex flex-col">
                        <div className="text-sm font-medium text-gray-900">{hourlyRateInfo.rate}</div>
                        <div className="text-xs text-gray-500 mt-0.5">{hourlyRateInfo.name}</div>
                      </div>
                    )}
                  </td>

                  <td className="px-6 py-4">
                    {item.tasks && item.tasks.length > 0 ? (
                      <div className="text-sm text-gray-900">
                        {item.tasks.length} {item.tasks.length === 1 ? 'task' : 'tasks'}
                      </div>
                    ) : (
                      <span className="text-sm text-gray-400">-</span>
                    )}
                  </td>

                  <td className="px-6 py-4">
                    <div className="text-sm text-gray-900">{item.estimatedHours ?? 0}h</div>
                  </td>

                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center justify-end space-x-2">
                      <button
                        onClick={() => onView(item)}
                        className="text-gray-400 hover:text-blue-600 transition-colors"
                        title="View labor item"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <BusinessActionButton
                        onClick={() => onEdit(item)}
                        className="text-gray-400 hover:text-purple-600 transition-colors"
                        title="Edit labor item" capability="write:inventory"
                      >
                        <Pencil className="w-4 h-4" />
                      </BusinessActionButton>
                      <BusinessActionButton
                        onClick={() => onDuplicate(item)}
                        className="text-gray-400 hover:text-green-600 transition-colors"
                        title="Duplicate labor item" capability="write:inventory"
                      >
                        <Copy className="w-4 h-4" />
                      </BusinessActionButton>
                      <BusinessActionButton
                        onClick={() => item.id && onDelete(item.id)}
                        className="text-gray-400 hover:text-red-600 transition-colors"
                        title="Delete labor item" capability="delete:inventory"
                      >
                        <Trash2 className="w-4 h-4" />
                      </BusinessActionButton>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100">
        <span className="text-sm text-gray-600">Page {pageNumber}</span>
        <div className="flex gap-2">
          <button type="button" onClick={onPrevious} disabled={!hasPrevious} className="px-4 py-2 rounded border disabled:opacity-40">Previous</button>
          <button type="button" onClick={onNext} disabled={!hasMore} className="px-4 py-2 rounded border disabled:opacity-40">Next</button>
        </div>
      </div>
    </div>
  );
};

export default LaborTable;
