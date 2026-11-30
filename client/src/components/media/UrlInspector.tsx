import { useState } from 'react';
import { Search, Loader2, Clipboard, X, AlertTriangle, ShieldCheck } from 'lucide-react';
import { MediaInspectionResult } from '../../types/media';

interface UrlInspectorProps {
  onInspected: (result: MediaInspectionResult) => void;
  loading: boolean;
  setLoading: (loading: boolean) => void;
}

export function UrlInspector({ onInspected, loading, setLoading }: UrlInspectorProps) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text.trim());
        setError(null);
      }
    } catch {
      // Fallback if clipboard API permission denied
    }
  };

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setError(null);
    setLoading(true);

    try {
      const token = localStorage.getItem('accessToken');
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch('/api/v1/media/inspect', {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: url.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Inspection failed');
      }

      onInspected(data.data);
    } catch (err: any) {
      setError(err.message || 'Failed to inspect media URL');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto">
      <form onSubmit={handleInspect} className="relative">
        <div className="relative flex items-center bg-slate-900/90 border border-slate-800 rounded-2xl p-2 shadow-2xl focus-within:border-emerald-500/60 focus-within:ring-2 focus-within:ring-emerald-500/20 transition-all">
          <div className="pl-3 pr-2 text-slate-500">
            <Search className="w-5 h-5" />
          </div>

          <input
            type="url"
            required
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Paste media URL (e.g. https://example.com/video.mp4)..."
            className="flex-1 bg-transparent py-2.5 px-2 text-sm text-white placeholder-slate-500 focus:outline-none"
          />

          {url && (
            <button
              type="button"
              onClick={() => {
                setUrl('');
                setError(null);
              }}
              className="p-1.5 text-slate-400 hover:text-white transition-colors"
              title="Clear"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={handlePaste}
            className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-white bg-slate-800/60 hover:bg-slate-800 rounded-xl transition-colors mr-2"
            title="Paste from clipboard"
          >
            <Clipboard className="w-3.5 h-3.5" />
            <span>Paste</span>
          </button>

          <button
            type="submit"
            disabled={loading || !url.trim()}
            className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-semibold text-sm rounded-xl transition-colors flex items-center space-x-2 shrink-0 shadow-lg shadow-emerald-500/20"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Inspecting...</span>
              </>
            ) : (
              <span>Inspect</span>
            )}
          </button>
        </div>
      </form>

      {/* SSRF & Permission Badge */}
      <div className="flex items-center justify-between px-3 py-2 text-[11px] text-slate-500 font-mono">
        <div className="flex items-center space-x-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>SSRF Shield Protected (RFC 1918 & Cloud Metadata Filtered)</span>
        </div>
        <span>Direct HTTP/HTTPS Media Supported</span>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="mt-4 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-start space-x-3 animate-in fade-in">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
          <div>
            <div className="font-semibold text-rose-300">Inspection Error</div>
            <div className="mt-0.5 text-rose-400/90 leading-relaxed">{error}</div>
          </div>
        </div>
      )}
    </div>
  );
}
