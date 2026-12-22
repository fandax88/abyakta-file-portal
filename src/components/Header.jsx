import React, { useRef, useEffect } from 'react';
import {
  Search,
  X,
  LayoutGrid,
  List,
  Sun,
  Moon,
  ShieldCheck,
  Lock,
  LogOut,
  FolderOpen,
  Radar,
  Server,
  Terminal,
} from 'lucide-react';

export default function Header({
  activeSection,
  onSectionChange,
  searchQuery,
  onSearchChange,
  viewMode,
  onViewModeChange,
  isDark,
  onToggleTheme,
  isEditor,
  onOpenAuthModal,
  onExitEditor,
  onResetRoot,
  authTriggerRef,
}) {
  const searchInputRef = useRef(null);
  const isFilesView = activeSection === 'files';

  useEffect(() => {
    if (!isFilesView) return undefined;
    const handleKeyDown = (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      const tag = document.activeElement?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === '/' && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFilesView]);

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
      <a
        href="#main-repository-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-lab-500 focus:px-3.5 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Langsung ke konten utama
      </a>

      {/* Thin top kinetic accent strip */}
      <div className="h-[2px] w-full bg-gradient-to-r from-lab-500 via-amber-400 to-lime-400" aria-hidden="true" />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-2.5 py-2.5 lg:flex-row lg:items-center lg:justify-between">
          {/* Brand + 3-Portal Command Deck Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <button
                type="button"
                onClick={() => {
                  onSectionChange('files');
                  onResetRoot();
                }}
                className="group flex items-center gap-2.5 rounded-md p-1 -ml-1 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500"
                title="Kembali ke Root Repository"
              >
                <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-lab-500 bg-lab-500 text-zinc-950 shadow-brutal-sm transition-transform group-hover:-translate-y-0.5">
                  <Terminal className="h-4.5 w-4.5 stroke-[2.5]" aria-hidden="true" />
                  <span
                    className="absolute -bottom-1 -right-1 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-surface)] bg-lime-400"
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-display text-base font-extrabold uppercase tracking-tight text-[var(--text-primary)]">
                      ABYAKTA
                    </span>
                    <span className="rounded border border-lab-500/40 bg-lab-500/15 px-1.5 py-0.2 font-mono text-[9px] font-bold uppercase tracking-widest text-lab-600 dark:text-lab-400">
                      OPS//V3
                    </span>
                  </div>
                  <p className="font-mono text-[10px] tracking-wide text-[var(--text-secondary)]">
                    file.abyakta-h.id
                  </p>
                </div>
              </button>

              {/* Segmented Deck Navigation: Repository | Monitor Domain | Monitor Server */}
              <nav
                aria-label="Navigasi utama portal"
                className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1"
              >
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    onSectionChange('files');
                  }}
                  aria-current={activeSection === 'files' ? 'page' : undefined}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] font-bold uppercase tracking-wide transition focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500 ${
                    activeSection === 'files'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] brutal-active'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Repo</span>
                </a>
                <a
                  href="/monitoring"
                  onClick={(e) => {
                    e.preventDefault();
                    onSectionChange('monitoring');
                  }}
                  aria-current={activeSection === 'monitoring' ? 'page' : undefined}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] font-bold uppercase tracking-wide transition focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500 ${
                    activeSection === 'monitoring'
                      ? 'bg-lab-500 text-zinc-950 border border-lab-400 brutal-active'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Domain</span>
                </a>
                <a
                  href="/monitoring-server"
                  onClick={(e) => {
                    e.preventDefault();
                    onSectionChange('server');
                  }}
                  aria-current={activeSection === 'server' ? 'page' : undefined}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 font-mono text-[11px] font-bold uppercase tracking-wide transition focus:outline-none focus-visible:ring-2 focus-visible:ring-lab-500 ${
                    activeSection === 'server'
                      ? 'bg-lime-400 text-zinc-950 border border-lime-300 brutal-active'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Server className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Server &amp; CCTV</span>
                </a>
              </nav>
            </div>

            {/* Mobile Controls */}
            <div className="flex items-center gap-1.5 lg:hidden">
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                aria-label={isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
              >
                {isDark ? (
                  <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {isEditor ? (
                <button
                  type="button"
                  onClick={onExitEditor}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-lime-500/40 bg-lime-500/15 px-3 font-mono text-[11px] font-bold uppercase text-lime-700 dark:text-lime-300"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-3 font-mono text-[11px] font-bold uppercase text-zinc-950 shadow-brutal-sm"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Editor</span>
                </button>
              )}
            </div>
          </div>

          {/* Right Side: Search + View Switcher (khusus Repo) + Theme + Editor */}
          <div className="flex flex-1 items-center justify-end gap-2 lg:max-w-xl">
            {isFilesView && (
              <>
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.isComposing || e.keyCode === 229) return;
                      if (e.key === 'Escape' && searchQuery) {
                        e.stopPropagation();
                        onSearchChange('');
                      }
                    }}
                    placeholder=">_ cari file, .exe, .iso, .ps1..."
                    aria-label="Cari berkas atau direktori"
                    className="h-9 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-14 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 transition focus:border-lab-500 focus:bg-[var(--bg-surface)] focus:outline-none"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => onSearchChange('')}
                      className="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      aria-label="Bersihkan kata kunci pencarian"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <kbd
                      aria-hidden="true"
                      className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[var(--text-secondary)] sm:inline-block"
                    >
                      ⌘K
                    </kbd>
                  )}
                </div>

                <div
                  className="inline-flex h-9 shrink-0 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
                  role="group"
                  aria-label="Mode tampilan daftar berkas"
                >
                  <button
                    type="button"
                    onClick={() => onViewModeChange('list')}
                    className={`inline-flex h-7 items-center gap-1 rounded px-2 font-mono text-[11px] font-semibold transition ${
                      viewMode === 'list'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    title="List View"
                    aria-pressed={viewMode === 'list'}
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden xl:inline">LIST</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewModeChange('grid')}
                    className={`inline-flex h-7 items-center gap-1 rounded px-2 font-mono text-[11px] font-semibold transition ${
                      viewMode === 'grid'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                    title="Grid View"
                    aria-pressed={viewMode === 'grid'}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden xl:inline">GRID</span>
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition hover:border-lab-500/60 hover:text-[var(--text-primary)] lg:inline-flex"
              title={isDark ? 'Beralih ke Light Mode' : 'Beralih ke Grafana Dark Mode'}
              aria-label={isDark ? 'Beralih ke Light Mode' : 'Beralih ke Dark Mode'}
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {isEditor ? (
              <div className="hidden items-center gap-1.5 lg:flex">
                <span className="inline-flex h-9 items-center gap-1.5 rounded-md border border-lime-500/40 bg-lime-500/15 px-3 font-mono text-[11px] font-bold uppercase text-lime-700 dark:text-lime-300">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>ROOT//EDITOR</span>
                </span>
                <button
                  type="button"
                  onClick={onExitEditor}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-[11px] font-bold uppercase text-[var(--text-secondary)] transition hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-500"
                  title="Keluar dari sesi Editor Mode"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Exit</span>
                </button>
              </div>
            ) : (
              <button
                ref={authTriggerRef}
                type="button"
                onClick={onOpenAuthModal}
                className="hidden h-9 shrink-0 items-center gap-1.5 rounded-md border border-lab-500 bg-lab-500 px-3.5 font-mono text-[11px] font-bold uppercase tracking-wide text-zinc-950 shadow-brutal-sm transition hover:-translate-y-0.5 hover:bg-lab-400 active:translate-y-0 lg:inline-flex"
              >
                <Lock className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                <span>Editor Mode</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
