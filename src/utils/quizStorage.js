const HISTORY_STORAGE_KEY = 'abyakta_uas_history_v1';

/**
 * Konversi skor 0–100 ke predikat nilai standar Universitas Terbuka.
 */
export function calculateUTGrade(score) {
  const s = Number(score) || 0;
  if (s >= 80) {
    return {
      grade: 'A',
      label: 'Sangat Baik',
      badgeClass:
        'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
      barClass: 'bg-emerald-500',
    };
  }
  if (s >= 70) {
    return {
      grade: 'B',
      label: 'Baik',
      badgeClass: 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300',
      barClass: 'bg-sky-500',
    };
  }
  if (s >= 56) {
    return {
      grade: 'C',
      label: 'Cukup (Lulus)',
      badgeClass:
        'border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300',
      barClass: 'bg-amber-500',
    };
  }
  if (s >= 45) {
    return {
      grade: 'D',
      label: 'Kurang',
      badgeClass:
        'border-orange-500/35 bg-orange-500/12 text-orange-800 dark:text-orange-300',
      barClass: 'bg-orange-500',
    };
  }
  return {
    grade: 'E',
    label: 'Perlu Latihan Ulang',
    badgeClass: 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
    barClass: 'bg-rose-500',
  };
}

/**
 * Pengacakan array tidak bias (Fisher-Yates).
 */
export function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Menyiapkan daftar soal Pilihan Ganda sesuai konfigurasi sesi
 * (filter modul, acak urutan soal, dan acak posisi opsi A-D dengan remapping kunci).
 */
export function prepareMcqSessionQuestions(
  rawQuestions,
  { selectedModules = [], questionLimit = 55, shuffleQuestions = true, shuffleOptions = true }
) {
  let pool =
    selectedModules.length > 0
      ? rawQuestions.filter((q) => selectedModules.includes(q.modulGroup))
      : [...rawQuestions];

  if (shuffleQuestions) {
    pool = shuffleArray(pool);
  }

  if (questionLimit > 0 && questionLimit < pool.length) {
    pool = pool.slice(0, questionLimit);
  }

  const letters = ['A', 'B', 'C', 'D'];
  return pool.map((q, idx) => {
    const originalCorrectText = q.options.find((o) => o.key === q.answer)?.text || '';
    const orderedOpts = shuffleOptions ? shuffleArray(q.options) : [...q.options];

    let mappedAnswer = q.answer;
    const remappedOptions = orderedOpts.map((opt, optIdx) => {
      const displayKey = letters[optIdx] || opt.key;
      if (opt.key === q.answer) {
        mappedAnswer = displayKey;
      }
      return {
        key: displayKey,
        originalKey: opt.key,
        text: opt.text,
      };
    });

    return {
      ...q,
      sessionIndex: idx + 1,
      displayOptions: remappedOptions,
      displayAnswer: mappedAnswer,
      originalCorrectText,
    };
  });
}

/**
 * Format detik menjadi HH:MM:SS atau MM:SS.
 */
export function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatDurationHuman(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  if (m === 0) return `${s} dtk`;
  return `${m} mnt ${s} dtk`;
}

/**
 * Membaca & menyimpan riwayat skor Simulasi UAS di localStorage.
 */
export function getQuizHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveQuizAttempt(attempt) {
  const entry = {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...attempt,
  };
  const next = [entry, ...getQuizHistory()].slice(0, 60);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Abaikan bila quota storage penuh
  }
  return next;
}

export function clearQuizHistory() {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Abaikan
  }
  return [];
}

/**
 * Mengelompokkan skor terbaik per paket mata kuliah untuk tampilan kartu katalog.
 */
export function computePackageStats(history) {
  const map = {};
  for (const item of history) {
    const cur = map[item.packageId] || {
      bestScore: -1,
      bestGrade: null,
      attempts: 0,
      lastTimestamp: null,
      lastMode: null,
    };
    cur.attempts += 1;
    if (item.score > cur.bestScore) {
      cur.bestScore = item.score;
      cur.bestGrade = item.grade || calculateUTGrade(item.score).grade;
    }
    if (!cur.lastTimestamp || new Date(item.timestamp) > new Date(cur.lastTimestamp)) {
      cur.lastTimestamp = item.timestamp;
      cur.lastMode = item.mode;
    }
    map[item.packageId] = cur;
  }
  return map;
}
