import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  X,
  FileUp,
  Ban,
  Trash2,
} from 'lucide-react';
import { formatBytes, formatEta } from '../utils/fileHelpers.js';

export default function UploadPanel({
  uploads,
  onSelectFiles,
  onCancelUpload,
  onClearFinishedUploads,
  currentFolderName,
  isDemoMode,
}) {
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const droppedFiles = Array.from(e.dataTransfer?.files || []);
    if (droppedFiles.length > 0) {
      onSelectFiles(droppedFiles);
    }
  };

  const handleFileChange = (e) => {
    const chosen = Array.from(e.target.files || []);
    if (chosen.length > 0) {
      onSelectFiles(chosen);
    }
    e.target.value = '';
  };

  const hasFinished = uploads.some(
    (u) => u.status === 'done' || u.status === 'error' || u.status === 'canceled'
  );

  return (
    <section
      aria-label="Google Drive resumable file uploader"
      className="grafana-panel p-4 sm:p-5"
    >
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            DIRECT RESUMABLE UPLOAD // GOOGLE DRIVE V3
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
            Browser-to-Drive streaming (bypasses Workers body limit) →{' '}
            <span className="font-bold text-[var(--text-primary)]">/{currentFolderName}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-3 font-mono text-[11px] font-bold uppercase text-zinc-950 hover:bg-lab-400"
          >
            <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Select Files</span>
          </button>

          {hasFinished && (
            <button
              type="button"
              onClick={onClearFinishedUploads}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono text-[10px] font-bold uppercase text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Done</span>
            </button>
          )}
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        aria-label="Upload dropzone: click or drag files here"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`flex flex-col items-center justify-center rounded-md border-2 border-dashed px-4 py-7 text-center transition ${
          isDragging
            ? 'border-lab-500 bg-lab-500/10'
            : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]/45 hover:border-lab-500/70'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          onChange={handleFileChange}
          className="hidden"
        />
        <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-md border border-lab-500/40 bg-lab-500/15 text-lab-500">
          <UploadCloud className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          Drag &amp; drop files here, or{' '}
          <span className="text-lab-500 underline">browse your computer</span>
        </p>
        <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
          Supports multi-GB ISO, EXE/MSI, ZIP/7Z, PDF, and lab automation scripts
          {isDemoMode ? ' • [Demo Mode]' : ''}
        </p>
      </div>

      {uploads.length > 0 && (
        <div className="mt-4 space-y-2.5" aria-live="polite">
          {uploads.map((item) => (
            <div
              key={item.uid}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <FileUp className="h-4 w-4 shrink-0 text-lab-500" aria-hidden="true" />
                  <span className="truncate font-mono text-xs font-bold text-[var(--text-primary)]">
                    {item.name}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
                    {item.status === 'done'
                      ? '100%'
                      : item.status === 'init'
                        ? 'INIT…'
                        : `${item.percent}%`}
                  </span>

                  {(item.status === 'uploading' || item.status === 'init') && (
                    <button
                      type="button"
                      onClick={() => onCancelUpload(item.uid)}
                      className="inline-flex h-6 items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 font-mono text-[10px] font-bold uppercase text-[var(--text-secondary)] hover:border-rose-500 hover:text-rose-500"
                      title="Cancel upload"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>

              <div
                className="mt-2 h-2 w-full overflow-hidden rounded-sm bg-[var(--border-subtle)]"
                role="progressbar"
                aria-valuenow={item.percent || 0}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Upload progress for ${item.name}`}
              >
                <div
                  className={`h-full transition-all duration-200 ${
                    item.status === 'done'
                      ? 'bg-lime-400'
                      : item.status === 'error'
                        ? 'bg-rose-500'
                        : item.status === 'canceled'
                          ? 'bg-zinc-500'
                          : 'bg-lab-500'
                  }`}
                  style={{ width: `${Math.max(item.percent || 0, item.status === 'init' ? 5 : 0)}%` }}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[var(--text-secondary)] tabular-nums">
                <span>
                  {formatBytes(item.loaded)} / {formatBytes(item.total)}
                </span>

                {item.status === 'uploading' && (
                  <span>
                    {formatBytes(item.speedBps)}/s • ETA {formatEta(item.etaSeconds)}
                  </span>
                )}

                {item.status === 'init' && <span>Initializing Google Drive resumable session…</span>}

                {item.status === 'done' && (
                  <span className="inline-flex items-center gap-1 font-bold text-lime-600 dark:text-lime-400">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>SAVED TO DRIVE</span>
                  </span>
                )}

                {item.status === 'canceled' && (
                  <span className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)]">
                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>CANCELED</span>
                  </span>
                )}

                {item.status === 'error' && (
                  <span className="inline-flex items-center gap-1 font-medium text-rose-500 wrap-anywhere">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{item.errorMessage || 'Upload failed'}</span>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
