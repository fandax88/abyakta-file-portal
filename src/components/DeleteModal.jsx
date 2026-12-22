import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X, Loader2, AlertCircle } from 'lucide-react';

export default function DeleteModal({ item, onClose, onConfirmDelete }) {
  const dialogRef = useRef(null);
  const cancelBtnRef = useRef(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState('');

  const isOpen = Boolean(item);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setError('');
      if (!dialog.open) {
        dialog.showModal();
      }
      setTimeout(() => cancelBtnRef.current?.focus(), 35);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleConfirm = async () => {
    if (!item || isDeleting) return;
    setIsDeleting(true);
    setError('');
    try {
      await onConfirmDelete(item);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to delete item.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current && !isDeleting) {
          onClose();
        }
      }}
      aria-labelledby="delete-modal-title"
      className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] shadow-2xl"
    >
      {item && (
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="delete-modal-title" className="font-display text-base font-bold uppercase text-[var(--text-primary)]">
                  Delete {item.isFolder ? 'Directory' : 'File'}?
                </h2>
                <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                  Item will be moved to Google Drive Trash
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={isDeleting}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              aria-label="Close confirmation dialog"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-3.5">
            <p className="font-mono text-xs font-semibold text-[var(--text-primary)] wrap-anywhere">
              {item.name}
            </p>
            {item.isFolder && (
              <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
                All files and subfolders inside will no longer appear on the portal.
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <button
              ref={cancelBtnRef}
              type="button"
              onClick={onClose}
              disabled={isDeleting}
              className="h-9 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 font-mono text-xs font-bold uppercase text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isDeleting}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-rose-600 px-4 font-mono text-xs font-bold uppercase text-white hover:bg-rose-500 disabled:opacity-55"
            >
              {isDeleting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Move to Trash</span>
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
