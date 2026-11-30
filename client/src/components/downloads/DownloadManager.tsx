import { useEffect, useState } from 'react';
import {
  Download,
  Clock,
  RotateCcw,
  XCircle,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Film,
  Music,
  Trash2,
  Radio,
} from 'lucide-react';
import { DownloadJob, JobStatus } from '../../types/download';
import { useSocket } from '../../context/SocketContext';

interface DownloadManagerProps {
  refreshTrigger: number;
}

export function DownloadManager({ refreshTrigger }: DownloadManagerProps) {
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  const { socket, connected } = useSocket();

  const fetchJobs = async () => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      setJobs([]);
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/v1/downloads', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setJobs(data.data.jobs || []);
      }
    } catch (err) {
      console.warn('Failed to fetch downloads:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJobs();
  }, [refreshTrigger]);

  // Real-Time Socket Event Listeners
  useEffect(() => {
    if (!socket) return;

    const handleProgress = (data: {
      jobId: string;
      percentage: number;
      downloadedBytes: number;
      totalBytes?: number;
      speed?: number;
      eta?: number;
    }) => {
      setJobs((prev) =>
        prev.map((job) => {
          if (job._id === data.jobId) {
            return {
              ...job,
              status: 'downloading',
              progress: {
                percentage: data.percentage,
                downloadedBytes: data.downloadedBytes,
                totalBytes: data.totalBytes ?? job.progress.totalBytes,
                speed: data.speed ?? job.progress.speed,
                eta: data.eta ?? job.progress.eta,
              },
            };
          }
          return job;
        })
      );
    };

    const handleQueued = (data: { jobId: string; status: JobStatus }) => {
      setJobs((prev) =>
        prev.map((job) =>
          job._id === data.jobId ? { ...job, status: 'queued' } : job
        )
      );
    };

    const handleStarted = (data: { jobId: string; status: JobStatus }) => {
      setJobs((prev) =>
        prev.map((job) =>
          job._id === data.jobId ? { ...job, status: 'downloading' } : job
        )
      );
    };

    const handleCompleted = (data: { jobId: string; fileId: string; status: JobStatus }) => {
      setJobs((prev) =>
        prev.map((job) =>
          job._id === data.jobId
            ? {
                ...job,
                status: 'completed',
                resultFileId: data.fileId,
                progress: { ...job.progress, percentage: 100 },
              }
            : job
        )
      );
    };

    const handleFailed = (data: {
      jobId: string;
      status: JobStatus;
      error: { code: string; message: string };
    }) => {
      setJobs((prev) =>
        prev.map((job) =>
          job._id === data.jobId
            ? { ...job, status: 'failed', error: data.error }
            : job
        )
      );
    };

    const handleCancelled = (data: { jobId: string; status: JobStatus }) => {
      setJobs((prev) =>
        prev.map((job) =>
          job._id === data.jobId ? { ...job, status: 'cancelled' } : job
        )
      );
    };

    socket.on('download:progress', handleProgress);
    socket.on('download:queued', handleQueued);
    socket.on('download:started', handleStarted);
    socket.on('download:completed', handleCompleted);
    socket.on('download:failed', handleFailed);
    socket.on('download:cancelled', handleCancelled);

    return () => {
      socket.off('download:progress', handleProgress);
      socket.off('download:queued', handleQueued);
      socket.off('download:started', handleStarted);
      socket.off('download:completed', handleCompleted);
      socket.off('download:failed', handleFailed);
      socket.off('download:cancelled', handleCancelled);
    };
  }, [socket]);

  // Slow fallback polling ONLY if socket is disconnected and active jobs exist
  useEffect(() => {
    if (connected) return; // Zero polling when WebSocket is healthy!

    const hasActiveJobs = jobs.some((j) =>
      ['pending', 'queued', 'processing', 'downloading'].includes(j.status)
    );

    if (!hasActiveJobs) return;

    const interval = setInterval(fetchJobs, 4000);
    return () => clearInterval(interval);
  }, [jobs, connected]);

  const handleCancel = async (jobId: string) => {
    const token = localStorage.getItem('accessToken');
    if (!token) return;

    setActionInProgress(jobId);
    try {
      await fetch(`/api/v1/downloads/${jobId}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleRetry = async (jobId: string) => {
    const token = localStorage.getItem('accessToken');
    if (!token) return;

    setActionInProgress(jobId);
    try {
      await fetch(`/api/v1/downloads/${jobId}/retry`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleDelete = async (jobId: string) => {
    const token = localStorage.getItem('accessToken');
    if (!token) return;

    setActionInProgress(jobId);
    try {
      const res = await fetch(`/api/v1/downloads/${jobId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setJobs((prev) => prev.filter((j) => j._id !== jobId));
      }
    } finally {
      setActionInProgress(null);
    }
  };

  const formatBytes = (bytes?: number) => {
    if (!bytes || bytes === 0) return '0 B';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
    if (mb >= 1) return `${mb.toFixed(1)} MB`;
    return `${(bytes / 1024).toFixed(0)} KB`;
  };

  const formatSpeed = (bytesPerSec?: number) => {
    if (!bytesPerSec || bytesPerSec === 0) return '0 KB/s';
    const mbps = bytesPerSec / (1024 * 1024);
    if (mbps >= 1) return `${mbps.toFixed(1)} MB/s`;
    return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  };

  const getStatusBadge = (status: JobStatus) => {
    switch (status) {
      case 'converting':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-violet-500/10 text-violet-400 border border-violet-500/20 animate-pulse">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span className="uppercase">CONVERTING (FFMPEG)</span>
          </span>
        );
      case 'downloading':
      case 'processing':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 animate-pulse">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span className="uppercase">{status}</span>
          </span>
        );
      case 'queued':
      case 'pending':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
            <Clock className="w-3 h-3" />
            <span className="uppercase">{status}</span>
          </span>
        );
      case 'completed':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <CheckCircle2 className="w-3 h-3" />
            <span>COMPLETED</span>
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
            <AlertCircle className="w-3 h-3" />
            <span>FAILED</span>
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-800 text-slate-400 border border-slate-700">
            <XCircle className="w-3 h-3" />
            <span>CANCELLED</span>
          </span>
        );
      default:
        return null;
    }
  };

  if (loading) {
    return (
      <div className="w-full max-w-3xl mx-auto mt-10 p-8 text-center text-slate-500 font-mono text-xs">
        Loading download jobs...
      </div>
    );
  }

  if (jobs.length === 0) {
    return null;
  }

  return (
    <div className="w-full max-w-3xl mx-auto mt-10">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2 text-sm font-semibold text-white">
          <Download className="w-4 h-4 text-emerald-400" />
          <span>Active & Recent Downloads</span>
        </div>

        <div className="flex items-center space-x-3">
          {connected ? (
            <span className="inline-flex items-center space-x-1 text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
              <Radio className="w-3 h-3 animate-pulse text-emerald-400" />
              <span>Live Socket</span>
            </span>
          ) : (
            <span className="text-[11px] font-mono text-slate-500">
              Polling Backup
            </span>
          )}
          <span className="text-xs text-slate-400 font-mono">{jobs.length} tasks</span>
        </div>
      </div>

      <div className="space-y-3">
        {jobs.map((job) => {
          const isActive = ['pending', 'queued', 'processing', 'downloading'].includes(job.status);
          const isFailedOrCancelled = ['failed', 'cancelled'].includes(job.status);
          const isActing = actionInProgress === job._id;

          return (
            <div
              key={job._id}
              className="p-5 bg-slate-900 border border-slate-800 rounded-2xl shadow-lg transition-all"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start space-x-3.5 flex-1 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-400 shrink-0 mt-0.5">
                    {job.selectedFormat.audioOnly ? (
                      <Music className="w-5 h-5 text-emerald-400" />
                    ) : (
                      <Film className="w-5 h-5 text-emerald-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono text-xs font-bold uppercase text-emerald-400 px-1.5 py-0.2 bg-emerald-500/10 rounded border border-emerald-500/20">
                        {job.selectedFormat.container}
                      </span>
                      <h4 className="text-sm font-semibold text-white truncate">
                        {job.mediaInfo.title || 'Untitled Download'}
                      </h4>
                    </div>

                    <div className="flex items-center space-x-3 text-[11px] text-slate-400 font-mono mt-1">
                      <span>{new Date(job.createdAt).toLocaleTimeString()}</span>
                      <span>&bull;</span>
                      <span>Quality: {job.selectedFormat.quality || 'original'}</span>
                      {job.progress.speed ? (
                        <>
                          <span>&bull;</span>
                          <span className="text-emerald-400">{formatSpeed(job.progress.speed)}</span>
                        </>
                      ) : null}
                      {job.progress.eta && job.progress.eta > 0 ? (
                        <>
                          <span>&bull;</span>
                          <span>ETA: {job.progress.eta}s</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center space-x-2 shrink-0">
                  {getStatusBadge(job.status)}

                  {isActive && (
                    <button
                      type="button"
                      disabled={isActing}
                      onClick={() => handleCancel(job._id)}
                      className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition-colors"
                      title="Cancel download"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  )}

                  {isFailedOrCancelled && (
                    <button
                      type="button"
                      disabled={isActing}
                      onClick={() => handleRetry(job._id)}
                      className="p-1.5 text-slate-400 hover:text-emerald-400 hover:bg-slate-800 rounded-lg transition-colors"
                      title="Retry download"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isActing}
                    onClick={() => handleDelete(job._id)}
                    className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg transition-colors"
                    title="Remove from history"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Progress Bar for Active or Completed Downloads */}
              <div className="mt-4">
                <div className="flex justify-between text-xs text-slate-400 font-mono mb-1.5">
                  <span>
                    {formatBytes(job.progress.downloadedBytes)}
                    {job.progress.totalBytes ? ` / ${formatBytes(job.progress.totalBytes)}` : ''}
                  </span>
                  <span>{job.progress.percentage}%</span>
                </div>
                <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      job.status === 'failed'
                        ? 'bg-rose-500'
                        : job.status === 'completed'
                        ? 'bg-emerald-500'
                        : 'bg-emerald-400'
                    }`}
                    style={{ width: `${job.progress.percentage}%` }}
                  ></div>
                </div>
              </div>

              {job.error && (
                <div className="mt-3 text-xs text-rose-400/90 font-mono">
                  Error: {job.error.message}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
