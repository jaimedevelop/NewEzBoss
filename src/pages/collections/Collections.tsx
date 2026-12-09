import { EzBossLoader } from '../../mainComponents/ui/EzBossLoader';
import { useAuthContext } from '../../contexts/AuthContext';
import BusinessActionButton from '../../mainComponents/ui/BusinessActionButton';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, FolderOpen, Copy, Trash2,  AlertCircle } from 'lucide-react';
import { Collection, getCollectionsPage, deleteCollection, duplicateCollection } from '../../services/collections';
import { updateCollectionLastAccessed } from '../../services/collections/collections.mutations';
import { Alert } from '../../mainComponents/ui/Alert';

const actionClassName =
  'group flex items-center gap-4 rounded-xl border-2 border-transparent bg-gradient-to-r p-4 text-white ' +
  'transition-all duration-300 enabled:active:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ' +
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ' +
  'md:min-h-[300px] md:flex-col md:justify-center md:gap-6 md:bg-gradient-to-br md:p-12 md:shadow-lg ' +
  'md:enabled:hover:scale-105 md:enabled:hover:shadow-2xl';
const actionIconClassName =
  'flex shrink-0 rounded-xl bg-white/20 p-3 transition-all duration-300 md:rounded-full md:p-8 ' +
  'md:group-enabled:group-hover:scale-110 md:group-enabled:group-hover:bg-white/30';
const actionTitleClassName = 'text-base font-bold md:mb-2 md:text-3xl';
const actionDescriptionClassName = 'mt-0.5 text-xs text-white/90 md:mt-0 md:text-lg';

const Collections: React.FC = () => {
  const navigate = useNavigate();
  const { canPerform } = useAuthContext();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [totalCollections, setTotalCollections] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState<string | null>(null);

  useEffect(() => {
    loadCollections();
  }, []);

  const loadCollections = async () => {
    setLoading(true);

    try {
      const result = await getCollectionsPage({ page: 1, limit: 3 });
      if (result.success && result.data) {
        setCollections(result.data.collections);
        setTotalCollections(result.data.total);
      }
    } catch (err) {
      console.error('Error loading collections:', err);
      setError('Failed to load collections');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCollection = async (collectionId: string) => {
    if (canPerform("write:collections")) await updateCollectionLastAccessed(collectionId);
    navigate(`/collections/${collectionId}`, { state: { from: '/collections' } });
  };

  const handleDuplicateCollection = async (collectionId: string, e: React.MouseEvent) => {
    e.stopPropagation();

    setDuplicating(collectionId);
    setError(null);

    try {
      const result = await duplicateCollection(collectionId);
      if (result.success) {
        await loadCollections();
      } else {
        setError('Failed to duplicate collection');
      }
    } catch (err) {
      setError('An unexpected error occurred while duplicating collection');
      console.error('Error duplicating collection:', err);
    } finally {
      setDuplicating(null);
    }
  };

  const handleDeleteCollection = async (collectionId: string, collectionName: string, e: React.MouseEvent) => {
    e.stopPropagation();

    if (!window.confirm(`Are you sure you want to delete "${collectionName}"?`)) {
      return;
    }

    try {
      const result = await deleteCollection(collectionId);
      if (result.success) {
        await loadCollections();
      } else {
        setError('Failed to delete collection');
      }
    } catch (err) {
      setError('An unexpected error occurred while deleting collection');
      console.error('Error deleting collection:', err);
    }
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center px-4">
      {/* Error Alert */}
      {error && (
        <div className="fixed top-4 right-4 z-50 max-w-md">
          <Alert type="error">
            <AlertCircle className="h-4 w-4" />
            <div>
              <p className="font-medium">Error</p>
              <p className="text-sm">{error}</p>
              <button
                onClick={() => setError(null)}
                className="text-xs underline mt-1"
              >
                Dismiss
              </button>
            </div>
          </Alert>
        </div>
      )}

      <div className="w-full max-w-5xl">
        <div className="text-center mb-12">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-orange-100 rounded-full mb-6">
            <FolderOpen className="w-10 h-10 text-orange-600" />
          </div>
          <h1 className="text-4xl font-bold text-gray-900 mb-4">
            Collections
          </h1>
          <p className="text-xl text-gray-600">
            Create and manage standardized workflows for common jobs
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-8">
          <BusinessActionButton
            capability="write:collections"
            onClick={() => navigate('/collections/create')}
            disabled={loading}
            className={`${actionClassName} from-orange-500 to-orange-600 md:enabled:hover:border-orange-500 md:enabled:hover:from-orange-600 md:enabled:hover:to-orange-700`}
          >
            <span className={actionIconClassName}>
              <Plus aria-hidden="true" className="h-7 w-7 md:h-16 md:w-16" />
            </span>
            <span className="text-left md:text-center">
              <span className={`block ${actionTitleClassName}`}>Create Collection</span>
              <span className={`block ${actionDescriptionClassName}`}>
                Set up product categories and filters
              </span>
            </span>
          </BusinessActionButton>

          <button
            onClick={() => navigate('/collections/list')}
            disabled={loading || totalCollections === 0}
            className={`${actionClassName} from-blue-500 to-blue-600 md:enabled:hover:border-blue-500 md:enabled:hover:from-blue-600 md:enabled:hover:to-blue-700`}
          >
            <span className={actionIconClassName}>
              <FolderOpen aria-hidden="true" className="h-7 w-7 md:h-16 md:w-16" />
            </span>
            <span className="text-left md:text-center">
              <span className={`block ${actionTitleClassName}`}>View Collections</span>
              <span className={`block ${actionDescriptionClassName}`}>
                {totalCollections === 0
                  ? 'No collections yet'
                  : `${totalCollections} collection${totalCollections !== 1 ? 's' : ''}`}
              </span>
            </span>
          </button>
        </div>

        {!loading && totalCollections > 0 && (
          <div className="mx-auto mt-12 max-w-2xl">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              Recent Collections
            </h2>
            <div className="grid gap-3">
              {collections.slice(0, 3).map((collection) => {
                const totalCategories =
                  collection.categoryCount ??
                  (collection.productCategoryTabs?.length || 0) +
                    (collection.laborCategoryTabs?.length || 0) +
                    (collection.toolCategoryTabs?.length || 0) +
                    (collection.equipmentCategoryTabs?.length || 0);

                return (
                  <div
                    key={collection.id}
                    className="group bg-white border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow cursor-pointer"
                    onClick={() => handleOpenCollection(collection.id!)}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0 mr-3">
                        <div className="flex items-start space-x-3 mb-2">
                          <div className="w-2 h-2 bg-orange-500 rounded-full mt-1.5 flex-shrink-0" />
                          <h3 className="font-medium text-gray-900">
                            {collection.name}
                          </h3>
                        </div>

                        {collection.description && (
                          <p className="text-sm text-gray-600 mb-2 ml-5 line-clamp-2">
                            {collection.description}
                          </p>
                        )}

                        <div className="ml-5">
                          <span className="text-xs text-gray-400">
                            {totalCategories} {totalCategories === 1 ? 'category' : 'categories'}
                          </span>
                        </div>
                      </div>

                      <div className="flex gap-1 flex-shrink-0">
                        <BusinessActionButton
                          onClick={(e) => handleDuplicateCollection(collection.id!, e)}
                          disabled={duplicating === collection.id}
                          className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100 disabled:opacity-50"
                          title="Duplicate collection" capability="write:collections"
                        >
                          {duplicating === collection.id ? (
                            <EzBossLoader className="w-4 h-4 animate-spin" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </BusinessActionButton>
                        <BusinessActionButton
                          onClick={(e) => handleDeleteCollection(collection.id!, collection.name, e)}
                          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100"
                          title="Delete collection" capability="delete:collections"
                        >
                          <Trash2 className="w-4 h-4" />
                        </BusinessActionButton>
                      </div>
                    </div>
                  </div>
                );
              })}

              {totalCollections > 3 && (
                <button
                  onClick={() => navigate('/collections/list')}
                  className="text-sm text-orange-600 hover:text-orange-700 font-medium py-2"
                >
                  View all {totalCollections} collections →
                </button>
              )}
            </div>
          </div>
        )}

        {!loading && totalCollections === 0 && (
          <div className="mt-12 text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-gray-100 rounded-full mb-4">
              <FolderOpen className="w-8 h-8 text-gray-400" />
            </div>
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              No collections yet
            </h3>
            <p className="text-gray-600 mb-6">
              Get started by creating your first workflow collection
            </p>
            <BusinessActionButton capability="write:collections"
              onClick={() => navigate('/collections/create')}
              className="inline-flex items-center px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors"
            >
              <Plus className="w-4 h-4 mr-2" />
              Create First Collection
            </BusinessActionButton>
          </div>
        )}
      </div>
    </div>
  );
};

export default Collections;
