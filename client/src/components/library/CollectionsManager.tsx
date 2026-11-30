import { useState, useEffect } from 'react';
import { MediaCollection, MediaFileItem } from '../../types/library';
import { useAuth } from '../../context/AuthContext';

interface CollectionsManagerProps {
  files: MediaFileItem[];
  onPlayFile: (file: MediaFileItem) => void;
  onRefreshStats: () => void;
}

export function CollectionsManager({ files, onPlayFile }: CollectionsManagerProps) {
  const { token } = useAuth();
  const [collections, setCollections] = useState<MediaCollection[]>([]);
  const [selectedCollection, setSelectedCollection] = useState<MediaCollection | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionDesc, setNewCollectionDesc] = useState('');
  const [selectedFileToAdd, setSelectedFileToAdd] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchCollections = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/v1/collections', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (data.success) {
        setCollections(data.data);
        if (selectedCollection) {
          const updated = data.data.find((c: MediaCollection) => c._id === selectedCollection._id);
          setSelectedCollection(updated || null);
        }
      }
    } catch {
      setErrorMessage('Failed to load collections');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchCollections();
    }
  }, [token]);

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim()) return;

    try {
      const res = await fetch('/api/v1/collections', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newCollectionName.trim(),
          description: newCollectionDesc.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setNewCollectionName('');
        setNewCollectionDesc('');
        setIsCreating(false);
        fetchCollections();
      } else {
        setErrorMessage(data.error?.message || 'Failed to create collection');
      }
    } catch {
      setErrorMessage('Failed to create collection');
    }
  };

  const handleDeleteCollection = async (collectionId: string) => {
    if (!window.confirm('Are you sure you want to delete this collection?')) return;
    try {
      const res = await fetch(`/api/v1/collections/${collectionId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (data.success) {
        if (selectedCollection?._id === collectionId) {
          setSelectedCollection(null);
        }
        fetchCollections();
      }
    } catch {
      setErrorMessage('Failed to delete collection');
    }
  };

  const handleAddFile = async () => {
    if (!selectedCollection || !selectedFileToAdd) return;
    try {
      const res = await fetch(`/api/v1/collections/${selectedCollection._id}/files`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ fileId: selectedFileToAdd }),
      });
      const data = await res.json();
      if (data.success) {
        setSelectedFileToAdd('');
        fetchCollections();
      }
    } catch {
      setErrorMessage('Failed to add file to collection');
    }
  };

  const handleRemoveFile = async (fileId: string) => {
    if (!selectedCollection) return;
    try {
      const res = await fetch(`/api/v1/collections/${selectedCollection._id}/files/${fileId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (data.success) {
        fetchCollections();
      }
    } catch {
      setErrorMessage('Failed to remove file from collection');
    }
  };

  return (
    <div className="space-y-6">
      {errorMessage && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs rounded-xl flex items-center justify-between">
          <span>{errorMessage}</span>
          <button onClick={() => setErrorMessage(null)} className="text-rose-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Header & Create button */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white">Media Collections & Playlists</h3>
          <p className="text-xs text-slate-400">Organize and group your downloaded videos and audio files</p>
        </div>
        <button
          onClick={() => setIsCreating(!isCreating)}
          className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium rounded-lg transition"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          <span>{isCreating ? 'Cancel' : 'New Collection'}</span>
        </button>
      </div>

      {/* Creation form */}
      {isCreating && (
        <form onSubmit={handleCreateCollection} className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-3">
          <h4 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">Create New Collection</h4>
          <input
            type="text"
            placeholder="Collection Name (e.g. Vacation Videos 2026)"
            value={newCollectionName}
            onChange={(e) => setNewCollectionName(e.target.value)}
            className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500"
            required
          />
          <input
            type="text"
            placeholder="Description (Optional)"
            value={newCollectionDesc}
            onChange={(e) => setNewCollectionDesc(e.target.value)}
            className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-sm text-white focus:outline-none focus:border-indigo-500"
          />
          <div className="flex justify-end space-x-2">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-3 py-1.5 text-xs text-slate-400 hover:text-white transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium rounded-lg transition"
            >
              Save Collection
            </button>
          </div>
        </form>
      )}

      {/* Collections layout: list + detail */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left Column: Collections List */}
        <div className="md:col-span-1 space-y-2">
          <div className="text-xs font-medium text-slate-400 px-1">YOUR COLLECTIONS ({collections.length})</div>
          {isLoading && <div className="text-xs text-slate-500 p-4 text-center">Loading collections...</div>}
          {!isLoading && collections.length === 0 && (
            <div className="p-6 bg-slate-900/50 border border-slate-800 rounded-xl text-center">
              <p className="text-xs text-slate-400">No collections yet.</p>
              <p className="text-[11px] text-slate-500 mt-1">Create one to organize your files.</p>
            </div>
          )}
          {collections.map((coll) => (
            <div
              key={coll._id}
              onClick={() => setSelectedCollection(coll)}
              className={`p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                selectedCollection?._id === coll._id
                  ? 'bg-indigo-600/10 border-indigo-500/50 text-white'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <div className="truncate mr-2">
                <div className="text-sm font-medium truncate">{coll.name}</div>
                <div className="text-xs text-slate-500">{(coll.files || []).length} media items</div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteCollection(coll._id);
                }}
                className="p-1 text-slate-500 hover:text-rose-400 rounded transition"
                title="Delete collection"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          ))}
        </div>

        {/* Right Column: Selected Collection Files */}
        <div className="md:col-span-2">
          {selectedCollection ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="text-base font-semibold text-white">{selectedCollection.name}</h4>
                  {selectedCollection.description && (
                    <p className="text-xs text-slate-400 mt-0.5">{selectedCollection.description}</p>
                  )}
                </div>
                <span className="text-xs font-mono px-2.5 py-1 bg-slate-800 rounded-lg text-slate-300">
                  {(selectedCollection.files || []).length} items
                </span>
              </div>

              {/* Add file to collection dropdown */}
              <div className="flex items-center space-x-2 pt-2 border-t border-slate-800">
                <select
                  value={selectedFileToAdd}
                  onChange={(e) => setSelectedFileToAdd(e.target.value)}
                  className="flex-1 px-3 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Select a library file to add...</option>
                  {files
                    .filter(
                      (f) => !(selectedCollection.files || []).some((cf) => cf._id === f._id)
                    )
                    .map((f) => (
                      <option key={f._id} value={f._id}>
                        {f.title} ({f.container.toUpperCase()})
                      </option>
                    ))}
                </select>
                <button
                  onClick={handleAddFile}
                  disabled={!selectedFileToAdd}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-medium rounded-lg transition"
                >
                  Add File
                </button>
              </div>

              {/* Files in this collection */}
              <div className="space-y-2 pt-2">
                {(selectedCollection.files || []).length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    No files in this collection yet. Select a file above to add.
                  </p>
                ) : (
                  (selectedCollection.files || []).map((file) => (
                    <div
                      key={file._id}
                      className="flex items-center justify-between p-3 bg-slate-950 rounded-lg border border-slate-800/80 hover:border-slate-700 transition"
                    >
                      <div className="flex items-center space-x-3 truncate">
                        <span className="text-[10px] uppercase font-bold px-2 py-0.5 bg-slate-800 text-indigo-300 rounded">
                          {file.container}
                        </span>
                        <span className="text-xs font-medium text-white truncate max-w-xs">{file.title}</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <button
                          onClick={() => onPlayFile(file)}
                          className="p-1.5 bg-indigo-600/20 hover:bg-indigo-600 text-indigo-400 hover:text-white rounded-md transition text-xs flex items-center space-x-1"
                        >
                          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                          <span>Play</span>
                        </button>
                        <button
                          onClick={() => handleRemoveFile(file._id)}
                          className="p-1.5 text-slate-500 hover:text-rose-400 rounded-md transition"
                          title="Remove from collection"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="h-full min-h-[200px] border border-dashed border-slate-800 rounded-xl flex flex-col items-center justify-center p-6 text-center text-slate-500">
              <svg className="w-8 h-8 mb-2 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
              <p className="text-xs">Select a collection on the left to view and manage its contents</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
