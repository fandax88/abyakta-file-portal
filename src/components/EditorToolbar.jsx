import React from 'react';
import { Upload, FolderPlus, ShieldCheck, Sparkles } from 'lucide-react';

export default function EditorToolbar({
  currentFolderName,
  showUploadPanel,
  onToggleUploadPanel,
  onOpenCreateFolder,
  activeUploadCount,
  createFolderTriggerRef,
}) {
  return (
    <div className="grafana-panel border-l-4 border-l-lime-400 p-3.5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 sm:items-center">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-lime-500/40 bg-lime-500/15 text-lime-600 dark:text-lime-400">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-lime-700 dark:text-lime-400">
                EDITOR CONSOLE
              </p>
              <span className="hidden items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)] sm:inline-flex">
                <Sparkles className="h-3 w-3 text-amber-400" aria-hidden="true" />
                Drag &amp; drop files anywhere
              </span>
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
              Target directory:{' '}
              <span className="font-bold text-[var(--text-primary)]">/{currentFolderName}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            ref={createFolderTriggerRef}
            type="button"
            onClick={onOpenCreateFolder}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 font-mono text-[11px] font-bold uppercase text-[var(--text-primary)] transition hover:border-lab-500"
          >
            <FolderPlus className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span>New Folder</span>
          </button>

          <button
            type="button"
            onClick={onToggleUploadPanel}
            aria-expanded={showUploadPanel}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3.5 font-mono text-[11px] font-bold uppercase transition ${
              showUploadPanel
                ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'border-lab-500 bg-lab-500 text-zinc-950 shadow-brutal-sm hover:bg-lab-400'
            }`}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showUploadPanel ? 'Hide Uploader' : 'Upload Files'}</span>
            {activeUploadCount > 0 && (
              <span className="ml-1 rounded bg-zinc-950/20 px-1.5 py-0.2 font-mono text-[10px] tabular-nums">
                {activeUploadCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
