import { useState } from 'react';
import { Film, Music, Check, Download, Layers, HardDrive, Loader2 } from 'lucide-react';
import { MediaInspectionResult, MediaFormatOption } from '../../types/media';

interface MediaPreviewCardProps {
  media: MediaInspectionResult;
  onEnqueueJob: (format: MediaFormatOption) => Promise<void>;
  enqueuing?: boolean;
  isAuthenticated?: boolean;
}

export function MediaPreviewCard({
  media,
  onEnqueueJob,
  enqueuing,
  isAuthenticated = false,
}: MediaPreviewCardProps) {
  const [selectedFormatId, setSelectedFormatId] = useState<string>(
    media.availableFormats[0]?.formatId || ''
  );

  const selectedFormat = media.availableFormats.find((f) => f.formatId === selectedFormatId);

  const formatBytes = (bytes?: number) => {
    if (!bytes) return 'Unknown Size';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) {
      return `${(mb / 1024).toFixed(2)} GB`;
    }
    return `${mb.toFixed(1)} MB`;
  };

  const handleEnqueue = () => {
    if (selectedFormat) {
      onEnqueueJob(selectedFormat);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto mt-8 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-300">
      {/* Top Media Header */}
      <div className="p-6 border-b border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            {media.mimeType?.startsWith('audio') ? (
              <Music className="w-6 h-6" />
            ) : (
              <Film className="w-6 h-6" />
            )}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-mono uppercase px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                {media.sourceDisplayName}
              </span>
              {media.mimeType && (
                <span className="text-xs font-mono text-slate-400">{media.mimeType}</span>
              )}
            </div>
            <h3 className="text-lg font-bold text-white mt-1 line-clamp-1">{media.title}</h3>
          </div>
        </div>

        <div className="flex items-center space-x-3 text-xs text-slate-400 font-mono bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800">
          <HardDrive className="w-4 h-4 text-emerald-400" />
          <span>{formatBytes(media.approximateFileSizeBytes)}</span>
        </div>
      </div>

      {/* Format Selection Matrix */}
      <div className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2 text-sm font-semibold text-white">
            <Layers className="w-4 h-4 text-emerald-400" />
            <span>Select Output Format</span>
          </div>
          <span className="text-xs text-slate-400">
            {media.availableFormats.length} options available
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {media.availableFormats.map((format) => {
            const isSelected = format.formatId === selectedFormatId;
            return (
              <button
                key={format.formatId}
                type="button"
                onClick={() => setSelectedFormatId(format.formatId)}
                className={`text-left p-4 rounded-xl border transition-all ${
                  isSelected
                    ? 'bg-emerald-500/10 border-emerald-500 text-white ring-1 ring-emerald-500/50'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-950'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center space-x-1.5">
                    {format.audioOnly ? (
                      <Music className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Film className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span className="font-mono text-xs font-bold uppercase">
                      {format.container}
                    </span>
                  </div>
                  {isSelected && (
                    <div className="w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center text-slate-950">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </div>
                  )}
                </div>
                <div className="text-xs font-medium text-white">{format.description}</div>
                <div className="text-[11px] text-slate-500 font-mono mt-1">
                  Quality: {format.quality}
                </div>
              </button>
            );
          })}
        </div>

        {/* Action Trigger Area */}
        <div className="mt-6 pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-slate-400">
            Selected: <span className="text-white font-mono">{selectedFormat?.description}</span>
          </div>

          <button
            type="button"
            disabled={enqueuing || !selectedFormat}
            onClick={handleEnqueue}
            className="w-full sm:w-auto px-6 py-2.5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-sm transition-colors flex items-center justify-center space-x-2 shadow-lg shadow-emerald-500/20"
          >
            {enqueuing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Enqueuing...</span>
              </>
            ) : !isAuthenticated && selectedFormat?.formatId === 'mp3-extract' ? (
              <>
                <Download className="w-4 h-4" />
                <span>Sign in to Convert to MP3</span>
              </>
            ) : !isAuthenticated ? (
              <>
                <Download className="w-4 h-4" />
                <span>Download Now (Guest)</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Enqueue Download Job</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
