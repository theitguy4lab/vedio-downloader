import { useState, useEffect, useCallback } from 'react';
import { MediaFileItem, StorageStats } from '../../types/library';
import { MediaPlayerModal } from './MediaPlayerModal';
import { CollectionsManager } from './CollectionsManager';
import { useAuth } from '../../context/AuthContext';

export function MediaLibrary() {
  const { token, isAuthenticated } = useAuth();

  const [files, setFiles] = useState<MediaFileItem[]>([]);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'all' | 'video' | 'audio' | 'favorites' | 'collections'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'fileSizeBytes' | 'title'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [selectedFileForPlayback, setSelectedFileForPlayback] = useState<MediaFileItem | null>(null);
  const [editingFileId, setEditingFileId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Storage stats fetch
  const fetchStats = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/v1/files/stats/storage', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        setStats(data.data);
      }
    } catch {
      // ignore
    }
  }, [token]);

  // Files fetch
  const fetchFiles = useCallback(async () => {
    if (!token) return;
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const queryParams = new URLSearchParams({
        sortBy,
        sortOrder,
        limit: '100',
      });

      if (searchQuery.trim()) {
        queryParams.set('search', searchQuery.trim());
      }

      if (activeTab === 'favorites') {
        queryParams.set('favorite', 'true');
      } else if (activeTab === 'video') {
        queryParams.set('container', 'mp4');
      } else if (activeTab === 'audio') {
        queryParams.set('container', 'mp3');
      }

      const res = await fetch(`/api/v1/files?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();

      if (data.success) {
        setFiles(data.data.items);
      } else {
        setErrorMessage(data.error?.message || 'Failed to fetch media files');
      }
    } catch {
      setErrorMessage('Network error fetching media files');
    } finally {
      setIsLoading(false);
    }
  }, [token, activeTab, searchQuery, sortBy, sortOrder]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchStats();
      if (activeTab !== 'collections') {
        fetchFiles();
      }
    }
  }, [isAuthenticated, fetchStats, fetchFiles, activeTab]);

  const handleToggleFavorite = async (file: MediaFileItem) => {
    try {
      const nextFavorite = !file.isFavorite;
      const res = await fetch(`/api/v1/files/${file._id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isFavorite: nextFavorite }),
      });
      const data = await res.json();
      if (data.success) {
        setFiles((prev) =>
          prev.map((f) => (f._id === file._id ? { ...f, isFavorite: nextFavorite } : f))
        );
      }
    } catch {
      setErrorMessage('Failed to update favorite status');
    }
  };

  const handleStartRename = (file: MediaFileItem) => {
    setEditingFileId(file._id);
    setEditingTitle(file.title);
  };

  const handleSaveRename = async (fileId: string) => {
    if (!editingTitle.trim()) return;
    try {
      const res = await fetch(`/api/v1/files/${fileId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title: editingTitle.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        setFiles((prev) =>
          prev.map((f) => (f._id === fileId ? { ...f, title: editingTitle.trim() } : f))
        );
        setEditingFileId(null);
      }
    } catch {
      setErrorMessage('Failed to rename file');
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    if (!window.confirm('Are you sure you want to delete this media file?')) return;
    try {
      const res = await fetch(`/api/v1/files/${fileId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        setFiles((prev) => prev.filter((f) => f._id !== fileId));
        fetchStats();
      } else {
        setErrorMessage(data.error?.message || 'Failed to delete file');
      }
    } catch {
      setErrorMessage('Network error deleting file');
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
  };

  const formatDate = (isoStr: string) => {
    try {
      const date = new Date(isoStr);
      return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return '';
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center max-w-2xl mx-auto space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center mx-auto">
          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
          </svg>
        </div>
        <h3 className="text-xl font-bold text-white">Media Library</h3>
        <p className="text-sm text-slate-400">
          Sign in or register an account to view and stream your personal downloaded media library.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Storage Quota Bar */}
      {stats && (
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Personal Storage</span>
              <span className="text-xs font-mono text-indigo-400 font-bold">
                {formatBytes(stats.totalSizeBytes)} / {formatBytes(stats.quotaBytes)} ({stats.usedPercentage}%)
              </span>
            </div>
            <div className="w-64 md:w-80 h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  stats.usedPercentage > 90
                    ? 'bg-rose-500'
                    : stats.usedPercentage > 75
                    ? 'bg-amber-500'
                    : 'bg-indigo-500'
                }`}
                style={{ width: `${Math.min(100, stats.usedPercentage)}%` }}
              />
            </div>
          </div>
          <div className="flex items-center space-x-4 text-xs text-slate-400">
            <div>
              <span className="font-semibold text-white">{stats.totalFiles}</span> completed files
            </div>
            <div className="h-4 w-px bg-slate-800" />
            <button
              onClick={() => {
                fetchStats();
                fetchFiles();
              }}
              className="text-indigo-400 hover:text-indigo-300 font-medium transition flex items-center space-x-1"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              <span>Refresh</span>
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs and Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Category Filter Tabs */}
        <div className="flex items-center space-x-1 bg-slate-900 p-1 rounded-xl border border-slate-800 overflow-x-auto">
          {[
            { id: 'all', label: 'All Files' },
            { id: 'video', label: 'Videos' },
            { id: 'audio', label: 'Audio Tracks' },
            { id: 'favorites', label: '★ Favorites' },
            { id: 'collections', label: 'Collections' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search & Sort Controls (only for file list views) */}
        {activeTab !== 'collections' && (
          <div className="flex items-center space-x-3">
            {/* Search Input */}
            <div className="relative flex-1 md:w-64">
              <input
                type="text"
                placeholder="Search library..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
              />
              <svg
                className="w-4 h-4 text-slate-500 absolute left-2.5 top-2"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>

            {/* Sort Dropdown */}
            <select
              value={`${sortBy}-${sortOrder}`}
              onChange={(e) => {
                const [sb, so] = e.target.value.split('-');
                setSortBy(sb as any);
                setSortOrder(so as any);
              }}
              className="px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-300 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="createdAt-desc">Newest First</option>
              <option value="createdAt-asc">Oldest First</option>
              <option value="fileSizeBytes-desc">Largest Size</option>
              <option value="fileSizeBytes-asc">Smallest Size</option>
              <option value="title-asc">Title (A-Z)</option>
            </select>
          </div>
        )}
      </div>

      {errorMessage && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs rounded-xl flex items-center justify-between">
          <span>{errorMessage}</span>
          <button onClick={() => setErrorMessage(null)} className="text-rose-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Main Content Area */}
      {activeTab === 'collections' ? (
        <CollectionsManager
          files={files}
          onPlayFile={(file) => setSelectedFileForPlayback(file)}
          onRefreshStats={fetchStats}
        />
      ) : (
        <div>
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="bg-slate-900/40 border border-slate-800/80 rounded-2xl h-56 animate-pulse" />
              ))}
            </div>
          ) : files.length === 0 ? (
            <div className="bg-slate-900/40 border border-dashed border-slate-800 rounded-2xl p-12 text-center max-w-md mx-auto space-y-3">
              <div className="w-12 h-12 rounded-xl bg-slate-800 text-slate-500 flex items-center justify-center mx-auto">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
                </svg>
              </div>
              <h4 className="text-sm font-semibold text-white">No Media Files Found</h4>
              <p className="text-xs text-slate-400">
                {searchQuery ? 'No results matched your search query.' : 'Download your first video or audio track to populate your library!'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {files.map((file) => {
                const isAudio = file.container === 'mp3' || file.mimeType.startsWith('audio');
                const downloadUrl = `/api/v1/files/${file._id}/download${token ? `?token=${token}` : ''}`;
                const thumbUrl = file.thumbnailPath
                  ? `/api/v1/files/${file._id}/thumbnail${token ? `?token=${token}` : ''}`
                  : null;

                return (
                  <div
                    key={file._id}
                    className="group bg-slate-900 border border-slate-800 hover:border-slate-700/80 rounded-2xl overflow-hidden shadow-lg transition flex flex-col justify-between"
                  >
                    {/* Media Card Thumbnail / Preview Header */}
                    <div className="relative h-36 bg-slate-950 flex items-center justify-center overflow-hidden">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={file.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-tr from-slate-950 to-slate-900">
                          {isAudio ? (
                            <div className="w-12 h-12 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                              </svg>
                            </div>
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center">
                              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                              </svg>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Play overlay button */}
                      <button
                        onClick={() => setSelectedFileForPlayback(file)}
                        className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition duration-200"
                        title="Play in browser"
                      >
                        <div className="w-12 h-12 rounded-full bg-indigo-600/90 hover:bg-indigo-500 text-white flex items-center justify-center shadow-lg transform active:scale-95 transition">
                          <svg className="w-6 h-6 fill-current ml-0.5" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        </div>
                      </button>

                      {/* Format Badge */}
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 text-[10px] font-bold rounded-md bg-black/70 backdrop-blur-sm text-white uppercase border border-white/10">
                        {file.container}
                      </span>

                      {/* Favorite Button */}
                      <button
                        onClick={() => handleToggleFavorite(file)}
                        className={`absolute top-2.5 right-2.5 p-1.5 rounded-lg backdrop-blur-sm transition ${
                          file.isFavorite
                            ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                            : 'bg-black/50 text-slate-400 hover:text-white border border-white/10'
                        }`}
                        title={file.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}
                      >
                        <svg
                          className="w-3.5 h-3.5 fill-current"
                          viewBox="0 0 24 24"
                        >
                          <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
                        </svg>
                      </button>
                    </div>

                    {/* Metadata & Actions */}
                    <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                      <div>
                        {editingFileId === file._id ? (
                          <div className="flex items-center space-x-1">
                            <input
                              type="text"
                              value={editingTitle}
                              onChange={(e) => setEditingTitle(e.target.value)}
                              className="w-full px-2 py-1 bg-slate-950 border border-slate-700 rounded text-xs text-white focus:outline-none focus:border-indigo-500"
                              autoFocus
                            />
                            <button
                              onClick={() => handleSaveRename(file._id)}
                              className="p-1 text-emerald-400 hover:text-emerald-300"
                              title="Save"
                            >
                              ✓
                            </button>
                            <button
                              onClick={() => setEditingFileId(null)}
                              className="p-1 text-slate-500 hover:text-slate-300"
                              title="Cancel"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between group/title">
                            <h4
                              className="text-xs font-semibold text-white line-clamp-2 leading-snug cursor-pointer hover:text-indigo-400 transition"
                              onClick={() => setSelectedFileForPlayback(file)}
                              title={file.title}
                            >
                              {file.title}
                            </h4>
                            <button
                              onClick={() => handleStartRename(file)}
                              className="opacity-0 group-hover/title:opacity-100 text-slate-500 hover:text-slate-300 p-0.5 transition ml-1"
                              title="Rename"
                            >
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                              </svg>
                            </button>
                          </div>
                        )}

                        <div className="flex items-center space-x-2 text-[11px] text-slate-500 mt-2 font-mono">
                          <span>{formatBytes(file.fileSizeBytes)}</span>
                          <span>•</span>
                          <span>{formatDate(file.createdAt)}</span>
                        </div>
                      </div>

                      {/* Card Action Buttons */}
                      <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                        <button
                          onClick={() => setSelectedFileForPlayback(file)}
                          className="flex items-center space-x-1 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition"
                        >
                          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                          <span>Play</span>
                        </button>

                        <div className="flex items-center space-x-1.5">
                          <a
                            href={downloadUrl}
                            download={file.originalFilename}
                            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
                            title="Direct download"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                            </svg>
                          </a>
                          <button
                            onClick={() => handleDeleteFile(file._id)}
                            className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg hover:bg-slate-800 transition"
                            title="Delete file"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* In-Browser Media Player Modal */}
      {selectedFileForPlayback && (
        <MediaPlayerModal
          file={selectedFileForPlayback}
          onClose={() => setSelectedFileForPlayback(null)}
        />
      )}
    </div>
  );
}
