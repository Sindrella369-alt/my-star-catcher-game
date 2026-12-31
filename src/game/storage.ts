import { Difficulty, LeaderboardEntry } from './types';

const STORAGE_KEYS = {
  highScore: 'star_catcher_high_score_v1',
  leaderboard: 'star_catcher_leaderboard_v1',
  muted: 'star_catcher_muted_v1',
  difficulty: 'star_catcher_difficulty_v1',
  playerName: 'star_catcher_player_name_v1',
} as const;

const MAX_LEADERBOARD_ENTRIES = 15;

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function loadHighScore(): number {
  if (!canUseStorage()) return 0;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.highScore);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function saveHighScore(score: number): number {
  const safeScore = Math.max(0, Math.floor(score));
  const current = loadHighScore();
  const next = Math.max(current, safeScore);
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(STORAGE_KEYS.highScore, String(next));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }
  return next;
}

export function loadMuted(): boolean {
  if (!canUseStorage()) return false;
  try {
    return window.localStorage.getItem(STORAGE_KEYS.muted) === 'true';
  } catch {
    return false;
  }
}

export function saveMuted(muted: boolean): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.muted, muted ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export function loadDifficulty(): Difficulty {
  if (!canUseStorage()) return 'medium';
  try {
    const value = window.localStorage.getItem(STORAGE_KEYS.difficulty);
    if (value === 'easy' || value === 'medium' || value === 'hard') {
      return value;
    }
    return 'medium';
  } catch {
    return 'medium';
  }
}

export function saveDifficulty(difficulty: Difficulty): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.difficulty, difficulty);
  } catch {
    // Ignore storage errors
  }
}

export function loadPlayerName(): string {
  if (!canUseStorage()) return '';
  try {
    return window.localStorage.getItem(STORAGE_KEYS.playerName) ?? '';
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.playerName, name.trim().slice(0, 20));
  } catch {
    // Ignore storage errors
  }
}

function isValidEntry(entry: unknown): entry is LeaderboardEntry {
  if (!entry || typeof entry !== 'object') return false;
  const candidate = entry as Partial<LeaderboardEntry>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.name === 'string' &&
    typeof candidate.score === 'number' &&
    Number.isFinite(candidate.score) &&
    (candidate.difficulty === 'easy' ||
      candidate.difficulty === 'medium' ||
      candidate.difficulty === 'hard') &&
    (candidate.outcome === 'win' || candidate.outcome === 'lose') &&
    typeof candidate.date === 'string'
  );
}

export function loadLeaderboard(): LeaderboardEntry[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.leaderboard);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isValidEntry)
      .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))
      .slice(0, MAX_LEADERBOARD_ENTRIES);
  } catch {
    return [];
  }
}

export function addLeaderboardEntry(
  input: Omit<LeaderboardEntry, 'id' | 'date'>
): LeaderboardEntry[] {
  const cleanName = input.name.trim().slice(0, 20) || 'Player';
  const entry: LeaderboardEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    score: Math.max(0, Math.floor(input.score)),
    targetScore: Math.max(1, Math.floor(input.targetScore)),
    difficulty: input.difficulty,
    outcome: input.outcome,
    date: new Date().toISOString(),
  };

  savePlayerName(cleanName);
  saveHighScore(entry.score);

  const next = [...loadLeaderboard(), entry]
    .sort((a, b) => b.score - a.score || b.date.localeCompare(a.date))
    .slice(0, MAX_LEADERBOARD_ENTRIES);

  if (canUseStorage()) {
    try {
      window.localStorage.setItem(STORAGE_KEYS.leaderboard, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  return next;
}

export function clearLeaderboard(): LeaderboardEntry[] {
  if (canUseStorage()) {
    try {
      window.localStorage.removeItem(STORAGE_KEYS.leaderboard);
    } catch {
      // Ignore storage errors
    }
  }
  return [];
}
