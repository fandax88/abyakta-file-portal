import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, ListPlus, X, AlertCircle, CheckCircle2 } from 'lucide-react';
import { normalizeClientHostname, parseBulkDomainInput } from '../../utils/monitorApi.js';

const GROUP_PRESETS = ['Produksi', 'Lab', 'Klien', 'Infrastruktur', 'Staging', 'Umum'];

export default function AddDomainModal({ isOpen, onClose, onAddDomains, existingDomains }) {
  const dialogRef = useRef(null);
  const singleInputRef = useRef(null);

  const [tab, setTab] = useState('single'); // 'single' | 'bulk'
  const [domainInput, setDomainInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [groupInput, setGroupInput] = useState('Produksi');
  const [notesInput, setNotesInput] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [autoScan, setAutoScan] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setDomainInput('');
      setLabelInput('');
      setNotesInput('');
      setBulkText('');
      setError('');
      if (!dialog.open) {
        dialog.showModal();
      }
      setTimeout(() => singleInputRef.current?.focus(), 35);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const existingSet = useMemo(
    () => new Set((existingDomains || []).map((d) => d.domain.toLowerCase())),
    [existingDomains]
  );

  const bulkPreview = useMemo(() => {
    if (tab !== 'bulk' || !bulkText.trim()) return { valid: [], invalid: [], duplicates: 0 };
    const { valid, invalid } = parseBulkDomainInput(bulkText, groupInput);
    const fresh = valid.filter((v) => !existingSet.has(v.domain));
    return {
      valid: fresh,
      invalid,
      duplicates: valid.length - fresh.length,
    };
  }, [tab, bulkText, groupInput, existingSet]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');

    if (tab === 'single') {
      const normalized = normalizeClientHostname(domainInput);
      if (!normalized) {
        setError('Format domain tidak valid. Contoh yang benar: abyakta-h.id atau file.abyakta-h.id');
        return;
      }
      if (existingSet.has(normalized)) {
        setError(`Domain "${normalized}" sudah ada di daftar pantau Anda.`);
        return;
      }
      onAddDomains(
        [
          {
            domain: normalized,
            label: labelInput.trim().slice(0, 60),
            group: groupInput.trim() || 'Umum',
            notes: notesInput.trim().slice(0, 200),
            addedAt: new Date().toISOString(),
          },
        ],
        autoScan
      );
      onClose();
      return;
    }

    // Bulk submit
    if (bulkPreview.valid.length === 0) {
      setError(
        bulkPreview.duplicates > 0
          ? 'Semua domain yang Anda masukkan sudah ada di daftar pantau.'
          : 'Tidak ditemukan domain valid. Masukkan satu domain per baris.'
      );
      return;
    }

    onAddDomains(bulkPreview.valid, autoScan);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="add-domain-modal-title"
      className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0 text-[var(--text-primary)] shadow-2xl"
    >
      <form onSubmit={handleSubmit} noValidate className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-lab-500/25 bg-lab-500/10 text-lab-600 dark:text-lab-400">
              <Globe className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="add-domain-modal-title" className="font-display text-base font-bold text-[var(--text-primary)]">
                Tambah Daftar Domain Monitoring
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Input satu domain atau tempel banyak domain sekaligus langsung dari web
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            aria-label="Tutup modal tambah domain"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Tabs: Single vs Bulk */}
        <div
          className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'single'}
            onClick={() => {
              setTab('single');
              setError('');
            }}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
              tab === 'single'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Satu Domain</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bulk'}
            onClick={() => {
              setTab('bulk');
              setError('');
            }}
            className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
              tab === 'bulk'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Input Massal (Bulk List)</span>
          </button>
        </div>

        {tab === 'single' ? (
          <div className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="single-domain-input"
                className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Domain / Subdomain <span className="text-rose-500">*</span>
              </label>
              <input
                ref={singleInputRef}
                id="single-domain-input"
                type="text"
                value={domainInput}
                onChange={(e) => {
                  setDomainInput(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Contoh: abyakta-h.id atau https://file.abyakta-h.id"
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 px-3.5 font-mono text-sm text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500/25"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="single-label-input"
                  className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Label Layanan (Opsional)
                </label>
                <input
                  id="single-label-input"
                  type="text"
                  maxLength={60}
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder="Mis. Portal Utama / API Lab"
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 text-xs text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="single-group-select"
                  className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Kategori Grup
                </label>
                <select
                  id="single-group-select"
                  value={groupInput}
                  onChange={(e) => setGroupInput(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 text-xs text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
                >
                  {GROUP_PRESETS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="single-notes-input"
                className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Catatan (Opsional)
              </label>
              <input
                id="single-notes-input"
                type="text"
                maxLength={200}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="Mis. Hosting Cloudflare Pages / VPS Biznet"
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 text-xs text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="bulk-domains-textarea"
                  className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                >
                  Tempel Daftar Domain (1 per baris)
                </label>
                <select
                  aria-label="Grup default untuk input massal"
                  value={groupInput}
                  onChange={(e) => setGroupInput(e.target.value)}
                  className="h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-[11px] text-[var(--text-primary)]"
                >
                  {GROUP_PRESETS.map((g) => (
                    <option key={g} value={g}>
                      Grup: {g}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                id="bulk-domains-textarea"
                rows={6}
                value={bulkText}
                onChange={(e) => {
                  setBulkText(e.target.value);
                  if (error) setError('');
                }}
                placeholder={'abyakta-h.id | Website Utama\nfile.abyakta-h.id | File Repository\nhttps://cloudflare.com\ngithub.com'}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/60 p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)] focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500/25"
              />
              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                Otomatis membersihkan <code className="font-mono">https://</code> &amp; path. Gunakan format{' '}
                <code className="font-mono">domain.id | Label</code> jika ingin menambahkan nama layanan.
              </p>
            </div>

            {bulkText.trim() && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 py-2 font-mono text-[11px]">
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {bulkPreview.valid.length} domain baru siap ditambah
                </span>
                {bulkPreview.duplicates > 0 && (
                  <span className="text-[var(--text-secondary)]">
                    • {bulkPreview.duplicates} sudah ada
                  </span>
                )}
                {bulkPreview.invalid.length > 0 && (
                  <span className="text-rose-600 dark:text-rose-400">
                    • {bulkPreview.invalid.length} format tidak valid diabaikan
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Opsi langsung scan */}
        <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={autoScan}
            onChange={(e) => setAutoScan(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--border-strong)] accent-lab-600"
          />
          <span>Langsung jalankan inspeksi penuh (HTTP, DNS, SSL, RDAP, IP) setelah disimpan</span>
        </label>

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
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)]"
          >
            Batal
          </button>
          <button
            type="submit"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-lab-600 px-5 text-xs font-semibold text-white shadow-sm hover:bg-lab-700"
          >
            <span>
              {tab === 'bulk' && bulkPreview.valid.length > 0
                ? `Simpan ${bulkPreview.valid.length} Domain`
                : 'Simpan Domain'}
            </span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
