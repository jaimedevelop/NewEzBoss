import { useInitialDraft, useInventoryDraft } from '../../inventoryDraft';
import { EzBossLoader } from '../../../../mainComponents/ui/EzBossLoader';
import BusinessActionButton from '../../../../mainComponents/ui/BusinessActionButton';
// src/pages/labor/components/LaborCreationModal.tsx
import React, { useState, useEffect } from 'react';
import { X, Clock, ListChecks, Info, TrendingUp } from 'lucide-react';
import { LaborCreationProvider, useLaborCreation } from '../../../../contexts/LaborCreationContext';
import { createLaborItem, updateLaborItem, LaborItem, LaborItemInput } from '../../../../services/inventory/labor';
import { useAuthContext } from '../../../../contexts/AuthContext';
import { Alert } from '../../../../mainComponents/ui/Alert';
import GeneralTab from './laborModal/GeneralTab';
import LaborCostTab from './laborModal/LaborCostTab';
import TaskTab from './laborModal/TaskTab';
import ClientPricingTab from './laborModal/ClientPricingTab';

interface LaborCreationModalProps {
  item: LaborItem | null;
  viewOnly?: boolean;
  editTasks?: boolean;
  onClose: () => void;
  onSave: (savedItem: LaborItem) => void;
}

type TabType = 'general' | 'labor-cost' | 'client-pricing' | 'tasks';

interface LaborCreationModalContentProps extends LaborCreationModalProps {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
}

const LaborCreationModalContent: React.FC<LaborCreationModalContentProps> = ({
  item, editTasks, viewOnly = false, onClose, onSave, activeTab, setActiveTab,
}) => {
  const { currentUser } = useAuthContext();
  const { state, resetForm, initializeForm } = useLaborCreation();
  const { formData } = state;
  const restored = useInitialDraft('labor', !viewOnly, item?.id);
  const clearDraft = useInventoryDraft('labor', item, formData, !viewOnly && state.isDirty);
  const closeEditor = () => {
    if (!viewOnly && (restored || state.isDirty) && !window.confirm('Discard unsaved changes?')) return;
    if (!viewOnly) clearDraft();
    onClose();
  };

  const [initialized, setInitialized] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (restored) {
      initializeForm(restored as unknown as typeof formData);
    } else if (item) {
      initializeForm({
        name: item.name || '',
        description: item.description || '',
        tradeId: item.tradeId || '',
        tradeName: item.tradeName || '',
        sectionId: item.sectionId || '',
        sectionName: item.sectionName || '',
        categoryId: item.categoryId || '',
        categoryName: item.categoryName || '',
        estimatedHours: item.estimatedHours?.toString() || '',
        flatRates: item.flatRates?.map(fr => ({
          id: fr.id,
          name: fr.name,
          rate: fr.rate.toString()
        })) || [],
        hourlyRates: item.hourlyRates?.map(hr => ({
          id: hr.id,
          name: hr.name,
          skillLevel: hr.skillLevel,
          hourlyRate: hr.hourlyRate.toString()
        })) || [],
        tasks: item.tasks?.map(t => ({
          id: t.id,
          name: t.name ?? '',
          description: t.description
        })) || [],
        pricingProfiles: item.pricingProfiles && item.pricingProfiles.length > 0
          ? item.pricingProfiles.map(p => ({
            id: p.id,
            name: p.name,
            strategy: p.strategy,
            unit: p.unit ?? '',
            baseRate: String(p.baseRate),
            minimumCharge: p.minimumCharge != null ? String(p.minimumCharge) : '',
            includedUnits: p.includedUnits != null ? String(p.includedUnits) : '',
            overageRate: p.overageRate != null ? String(p.overageRate) : '',
            defaultEstimatedHours: p.defaultEstimatedHours != null ? String(p.defaultEstimatedHours) : '',
            isDefault: p.isDefault ?? false,
          }))
          : (item.flatRates ?? []).map((fr, idx) => ({
            id: fr.id,
            name: fr.name,
            strategy: 'flat' as const,
            unit: '',
            baseRate: String(fr.rate),
            minimumCharge: '',
            includedUnits: '',
            overageRate: '',
            isDefault: idx === 0,
          })),
        materialEntries: item.materialEntries?.map(m => ({
          id: m.id,
          name: m.name,
          quantity: m.quantity.toString(),
          pricePerUnit: m.pricePerUnit.toString(),
          description: m.description ?? '',
        })) || [],
        isActive: item.isActive ?? true
      } as any);
    } else {
      resetForm();
    }
    setInitialized(true);
  }, [item, restored]);

  const tabs = [
    { id: 'general', label: 'General', icon: Info, color: 'purple' },
    { id: 'labor-cost', label: 'Labor Cost', icon: Clock, color: 'green' },
    { id: 'client-pricing', label: 'Client Pricing', icon: TrendingUp, color: 'indigo' },
    { id: 'tasks', label: 'Tasks', icon: ListChecks, color: 'orange' },
  ];

  const validate = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.name.trim()) newErrors.name = 'Name is required';
    if (!formData.tradeId.trim()) newErrors.tradeId = 'Trade is required';
    if (!formData.sectionId.trim()) newErrors.sectionId = 'Section is required';
    if (!formData.categoryId.trim()) newErrors.categoryId = 'Category is required';
    const hours = Number(formData.estimatedHours);
    if (!Number.isFinite(hours) || hours < 0 || hours > 99999999.99) {
      newErrors.estimatedHours = 'Enter a valid estimate between 0 and 99,999,999.99 hours';
    }
    setValidationErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validate()) {
      // Do NOT redirect — let the user stay where they are and see the banner
      return;
    }

    if (!currentUser?.uid) {
      setError('You must be logged in to save labor items');
      return;
    }

    setIsSaving(true);

    try {
      const profiles = ((formData as any).pricingProfiles ?? []) as any[];
      const materials = ((formData as any).materialEntries ?? []) as any[];

      const laborData: LaborItemInput = {
        name: formData.name.trim(),
        description: formData.description.trim(),
        tradeId: formData.tradeId.trim(),
        tradeName: formData.tradeName.trim(),
        sectionId: formData.sectionId.trim(),
        sectionName: formData.sectionName.trim(),
        categoryId: formData.categoryId.trim(),
        categoryName: formData.categoryName.trim(),
        isActive: formData.isActive,
        estimatedHours: formData.estimatedHours === '' ? null : Number(formData.estimatedHours),
        ...(item?.id && {
          flatRates: formData.flatRates
            .filter(fr => fr.name && fr.rate)
            .map(fr => ({ id: fr.id, name: fr.name, rate: parseFloat(fr.rate) })),
        }),
        hourlyRates: formData.hourlyRates
          .filter(hr => hr.name && hr.hourlyRate)
          .map(hr => ({ id: hr.id, name: hr.name, skillLevel: hr.skillLevel, hourlyRate: parseFloat(hr.hourlyRate) })),
        tasks: formData.tasks
          .filter(t => t.name?.trim())
          .map(t => ({ id: t.id, name: t.name, description: t.description })),
        pricingProfiles: profiles
          .filter((p: any) => p.name && p.baseRate)
          .map((p: any) => ({
            id: item?.pricingProfiles?.some(profile => profile.id === p.id) ? p.id : undefined,
            name: p.name,
            strategy: p.strategy,
            unit: p.unit || undefined,
            baseRate: parseFloat(p.baseRate),
            minimumCharge: p.minimumCharge ? parseFloat(p.minimumCharge) : undefined,
            includedUnits: p.includedUnits ? parseFloat(p.includedUnits) : undefined,
            overageRate: p.overageRate ? parseFloat(p.overageRate) : undefined,
            defaultEstimatedHours: p.defaultEstimatedHours ? parseFloat(p.defaultEstimatedHours) : undefined,
            additionalCharges: item?.pricingProfiles?.find(profile => profile.id === p.id)?.additionalCharges,
            isDefault: p.isDefault,
          })),
        materialEntries: materials
          .filter((m: any) => m.name && m.quantity && m.pricePerUnit)
          .map((m: any) => ({
            id: m.id,
            name: m.name.trim(),
            quantity: parseFloat(m.quantity),
            pricePerUnit: parseFloat(m.pricePerUnit),
            ...(m.description?.trim() && { description: m.description.trim() }),
          })),
      };

      let result;
      if (item?.id) {
        result = await updateLaborItem(item.id, laborData);
      } else {
        result = await createLaborItem(laborData, currentUser.uid);
      }

      if (result.success) {
        const savedItem: LaborItem = {
          ...laborData,
          estimatedHours: laborData.estimatedHours ?? undefined,
          id: item?.id || result.data,
          userId: currentUser.uid
        } as LaborItem;

        clearDraft();
        onSave(savedItem);
        resetForm();
        onClose();
      } else {
        setError(result.error || 'Failed to save labor item');
      }
    } catch (err) {
      console.error('Error saving labor item:', err);
      setError('An unexpected error occurred');
    } finally {
      setIsSaving(false);
    }
  };

  const renderTabContent = () => {
    // The hierarchy picker reads its initial trade when it mounts.
    if (!initialized) return null;
    const disabled = viewOnly || isSaving;
    switch (activeTab) {
      case 'general': return <GeneralTab disabled={disabled} />;
      case 'labor-cost': return <LaborCostTab disabled={disabled} />;
      case 'client-pricing': return (
        <ClientPricingTab
          disabled={disabled}
          onNavigateToGeneral={() => setActiveTab('general')}
          hasGeneralErrors={Object.keys(validationErrors).length > 0}
        />
      );
      case 'tasks': return <TaskTab disabled={disabled} />;
      default: return null;
    }
  };

  const getModalTitle = () => {
    if (viewOnly) return 'View Labor Item';
    if (item?.id) return 'Edit Labor Item';
    return 'Add Labor Item';
  };

  const hasGeneralError = !!(
    validationErrors.name ||
    validationErrors.tradeId ||
    validationErrors.sectionId ||
    validationErrors.categoryId ||
    validationErrors.estimatedHours
  );

  return (
    <div data-bug-modal className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200 sticky top-0 bg-white z-10">
          <h2 className="text-2xl font-bold text-gray-900">{getModalTitle()}</h2>
          <button
            onClick={closeEditor}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
            disabled={isSaving}
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mx-6 mt-4">
            <Alert type="error" onClose={() => setError('')}>{error}</Alert>
          </div>
        )}

        {/* Tabs */}
        <div className="border-b border-gray-200 sticky top-[73px] bg-white z-10">
          <nav className="flex -mb-px">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as TabType)}
                  disabled={isSaving}
                  aria-selected={activeTab === tab.id}
                  className={`flex-1 flex items-center justify-center space-x-2 py-4 px-1 border-b-2 font-medium text-sm transition-colors ${activeTab === tab.id
                    ? `border-${tab.color}-500 text-${tab.color}-600`
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                    } ${isSaving ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{tab.label}</span>
                  {tab.id === 'general' && hasGeneralError && (
                    <span className="ml-1 w-2 h-2 bg-red-500 rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6">
          <div className="mb-6">{renderTabContent()}</div>
          {validationErrors.estimatedHours && <Alert type="error">{validationErrors.estimatedHours}</Alert>}

          {!viewOnly && activeTab !== 'general' && Object.keys(validationErrors).length > 0 && (
            <div className="mb-6">
              <Alert type="warning">
                Please fix errors in the General tab before saving.{' '}
                <button
                  type="button"
                  onClick={() => setActiveTab('general')}
                  className="underline font-semibold hover:opacity-80 transition-opacity"
                >
                  Go to General tab
                </button>
              </Alert>
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-6 border-t border-gray-200">
            <button
              type="button"
              onClick={closeEditor}
              disabled={isSaving}
              className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {viewOnly ? 'Close' : editTasks ? 'Back to list' : 'Cancel'}
            </button>
            {!viewOnly && (
              <BusinessActionButton
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center" capability="write:inventory"
              >
                {isSaving ? (
                  <>
                    <EzBossLoader className="h-4 w-4 mr-2" />
                    Saving...
                  </>
                ) : (
                  <>{item?.id ? 'Update Labor Item' : 'Create Labor Item'}</>
                )}
              </BusinessActionButton>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

// Wrapper to hold activeTab state at the provider level so it can be passed down
// activeTab lives here — outside the provider — so setActiveTab
// re-renders only this wrapper, NOT the provider (which would remount it).
// The provider is memoized by being declared as a stable wrapper below.
const LaborCreationModalInner: React.FC<LaborCreationModalProps> = (props) => {
  const [activeTab, setActiveTab] = useState<TabType>(props.editTasks ? 'tasks' : 'general');
  return (
    <LaborCreationModalContent
      {...props}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
    />
  );
};

const LaborCreationModalWrapper: React.FC<LaborCreationModalProps> = (props) => (
  <LaborCreationProvider>
    <LaborCreationModalInner {...props} />
  </LaborCreationProvider>
);

export const LaborCreationModal = LaborCreationModalWrapper;
export default LaborCreationModal;
