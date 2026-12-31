import React, { useState } from 'react';
import { Trophy, Trash2, X } from 'lucide-react';
import { DIFFICULTY_CONFIGS, Difficulty, LeaderboardEntry } from '../game/types';

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  highScore: number;
  onClose: () => void;
  onClear: () => void;
}

type FilterOption = 'all' | Difficulty;

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  entries,
  highScore,
  onClose,
  onClear,
}) => {
  const [filter, setFilter] = useState<FilterOption>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const visibleEntries =
    filter === 'all' ? entries : entries.filter((entry) => entry.difficulty === filter);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030712]/80 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
    >
      <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-xl border border-slate-700/80 bg-[#0b162c] p-5 text-left shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="leaderboard-title"
              className="flex items-center gap-2 text-xl font-bold text-amber-100"
            >
              <Trophy className="h-5 w-5 text-amber-300" aria-hidden="true" />
              <span>Leaderboard</span>
            </h2>
            <p className="mt-1 text-xs text-slate-400 tabular-nums">
              Best score {highScore} · Saved on this device
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close leaderboard"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Interactive difficulty filter tabs */}
        <div className="mt-4 flex items-center gap-1 rounded-lg bg-slate-900/90 p-1">
          {(['all', 'easy', 'medium', 'hard'] as FilterOption[]).map((option) => {
            const active = filter === option;
            const label = option === 'all' ? 'All' : DIFFICULTY_CONFIGS[option].label;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setFilter(option)}
                className={`min-h-9 flex-1 cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-200 ${
                  active
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Score rows */}
        <div className="mt-4 min-h-40 flex-1 overflow-y-auto pr-1">
          {visibleEntries.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center text-center">
              <p className="text-sm font-medium text-slate-300">No saved scores yet</p>
              <p className="mt-1 text-xs text-slate-400">
                Finish a round and enter your name to claim the top spot.
              </p>
            </div>
          ) : (
            <ol className="divide-y divide-slate-800/80">
              {visibleEntries.map((entry, idx) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`w-6 shrink-0 text-right font-mono text-xs font-bold tabular-nums ${
                        idx === 0
                          ? 'text-amber-300'
                          : idx === 1
                            ? 'text-slate-200'
                            : idx === 2
                              ? 'text-amber-500'
                              : 'text-slate-500'
                      }`}
                    >
                      {idx + 1}.
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-100">{entry.name}</p>
                      <p className="text-xs text-slate-400">
                        {DIFFICULTY_CONFIGS[entry.difficulty].label}
                        <span aria-hidden="true"> · </span>
                        {entry.outcome === 'win' ? 'Won' : 'Ended'}
                        {formatShortDate(entry.date) ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            {formatShortDate(entry.date)}
                          </>
                        ) : null}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="text-base font-bold text-amber-200">{entry.score}</span>
                    <span className="ml-1 text-xs text-slate-500">/ {entry.targetScore}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Footer actions */}
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-800 pt-4">
          {entries.length > 0 ? (
            confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    setConfirmClear(false);
                  }}
                  className="min-h-10 cursor-pointer rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-400 whitespace-nowrap shrink-0"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-10 cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-800 hover:text-rose-300 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Scores</span>
              </button>
            )
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-10 cursor-pointer rounded-lg bg-amber-400 px-5 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
