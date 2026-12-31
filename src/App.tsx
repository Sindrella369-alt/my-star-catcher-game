/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Expand,
  Magnet,
  Shield,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { LeaderboardModal } from './components/LeaderboardModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SoundEngine } from './game/audio';
import { StarCatcherEngine } from './game/engine';
import {
  addLeaderboardEntry,
  clearLeaderboard,
  loadDifficulty,
  loadHighScore,
  loadLeaderboard,
  loadMuted,
  loadPlayerName,
  saveDifficulty,
  saveHighScore,
  saveMuted,
} from './game/storage';
import {
  DIFFICULTY_CONFIGS,
  DIFFICULTY_ORDER,
  Difficulty,
  HudSnapshot,
  LeaderboardEntry,
  POWERUP_DURATIONS,
} from './game/types';

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill={filled ? '#fb7185' : 'none'}
      stroke={filled ? '#fda4af' : 'rgba(226, 232, 240, 0.35)'}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="sm:h-5 sm:w-5"
    >
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  );
}

function NormalStarGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="#fde047" stroke="#f59e0b" strokeWidth="1.5" aria-hidden="true">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function BonusStarGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="#a5f3fc" stroke="#06b6d4" strokeWidth="1.5" aria-hidden="true">
      <polygon points="12 2 14.8 9.2 22 12 14.8 14.8 12 22 9.2 14.8 2 12 9.2 9.2 12 2" />
    </svg>
  );
}

function MeteorGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="#450a0a" stroke="#ef4444" strokeWidth="2" aria-hidden="true">
      <polygon points="12 2 17 5 21 10 19 16 14 21 8 20 3 15 4 8 8 4" />
      <line x1="9" y1="9" x2="15" y2="15" stroke="#fca5a5" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="15" y1="9" x2="9" y2="15" stroke="#fca5a5" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<StarCatcherEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const highScoreRef = useRef<number>(loadHighScore());
  const modalOpenRef = useRef<boolean>(false);

  const [difficulty, setDifficulty] = useState<Difficulty>(() => loadDifficulty());
  const [highScore, setHighScore] = useState<number>(() => highScoreRef.current);
  const [isNewHighScore, setIsNewHighScore] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(() => loadMuted());
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  const [showLeaderboard, setShowLeaderboard] = useState<boolean>(false);
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const [scoreSaved, setScoreSaved] = useState<boolean>(false);

  const initialConfig = DIFFICULTY_CONFIGS[difficulty];
  const [hud, setHud] = useState<HudSnapshot>({
    phase: 'title',
    difficulty,
    score: 0,
    targetScore: initialConfig.targetScore,
    lives: initialConfig.startingLives,
    maxLives: initialConfig.maxLives,
    streak: 0,
    activePowerUps: { magnet: 0, shield: 0, wide: 0, slow: 0 },
  });

  useEffect(() => {
    modalOpenRef.current = showLeaderboard;
  }, [showLeaderboard]);

  const handleToggleMute = useCallback(() => {
    const sound = soundRef.current;
    if (!sound) return;
    sound.unlock();
    const nextMuted = sound.toggleMute();
    setMuted(nextMuted);
    saveMuted(nextMuted);
    if (!nextMuted) {
      sound.playUiClick();
      const phase = engineRef.current?.getPhase();
      sound.startMusic(phase === 'playing' ? 0.24 : 0.14);
    }
  }, []);

  const handleSelectDifficulty = useCallback((next: Difficulty) => {
    setDifficulty(next);
    saveDifficulty(next);
    engineRef.current?.setDifficulty(next);
    soundRef.current?.unlock();
    soundRef.current?.playUiClick();
  }, []);

  const handleStartOrRestart = useCallback(() => {
    setIsNewHighScore(false);
    setScoreSaved(false);
    const sound = soundRef.current;
    if (sound) {
      sound.unlock();
      sound.playUiClick();
      sound.startMusic(0.24);
    }
    engineRef.current?.startGame(difficulty);
  }, [difficulty]);

  const handleReturnToTitle = useCallback(() => {
    soundRef.current?.unlock();
    soundRef.current?.playUiClick();
    soundRef.current?.setMusicLevel(0.14);
    engineRef.current?.returnToTitle();
  }, []);

  const handleSaveLeaderboard = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      if (scoreSaved || (hud.phase !== 'win' && hud.phase !== 'lose')) {
        return;
      }
      const nextList = addLeaderboardEntry({
        name: playerName.trim() || 'Player',
        score: hud.score,
        targetScore: hud.targetScore,
        difficulty: hud.difficulty,
        outcome: hud.phase,
      });
      setLeaderboard(nextList);
      setScoreSaved(true);
      const updatedBest = saveHighScore(hud.score);
      highScoreRef.current = updatedBest;
      setHighScore(updatedBest);
      soundRef.current?.unlock();
      soundRef.current?.playUiClick();
    },
    [hud.difficulty, hud.phase, hud.score, hud.targetScore, playerName, scoreSaved]
  );

  const handleClearLeaderboard = useCallback(() => {
    setLeaderboard(clearLeaderboard());
    soundRef.current?.unlock();
    soundRef.current?.playUiClick();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const sound = new SoundEngine(loadMuted());
    soundRef.current = sound;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    const finalizeRound = (finalScore: number, didWin: boolean) => {
      const prevBest = highScoreRef.current;
      const nextBest = saveHighScore(finalScore);
      highScoreRef.current = nextBest;
      setHighScore(nextBest);
      setIsNewHighScore(finalScore > prevBest && finalScore > 0);
      setScoreSaved(false);
      sound.setMusicLevel(0.11);
      if (didWin) {
        sound.playWin();
      } else {
        sound.playLose();
      }
    };

    const engine = new StarCatcherEngine(
      canvas,
      {
        onHudChange: setHud,
        onStarCatch: (streak) => sound.playStarCatch(streak),
        onBonusCatch: () => sound.playBonusCatch(),
        onPowerUp: () => sound.playPowerUp(),
        onExtraLife: () => sound.playExtraLife(),
        onShieldBlock: () => sound.playShieldBlock(),
        onStarMiss: () => sound.playStarMiss(),
        onMeteorHit: () => sound.playMeteorHit(),
        onWin: (score) => finalizeRound(score, true),
        onLose: (score) => finalizeRound(score, false),
      },
      motionQuery.matches,
      loadDifficulty()
    );
    engineRef.current = engine;

    const handleMotionChange = (event: MediaQueryListEvent) => {
      engine.setReducedMotion(event.matches);
    };
    motionQuery.addEventListener('change', handleMotionChange);

    const handleResize = () => {
      engine.resize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', handleResize);

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        Boolean(target?.isContentEditable);

      if (isTyping || modalOpenRef.current) {
        return;
      }

      const code = event.code;
      const phase = engine.getPhase();

      if (code === 'ArrowLeft' || code === 'KeyA') {
        if (phase === 'playing') {
          event.preventDefault();
          engine.setLeftHeld(true);
        }
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        if (phase === 'playing') {
          event.preventDefault();
          engine.setRightHeld(true);
        }
      } else if (code === 'KeyM' && !event.repeat) {
        const nextMuted = sound.toggleMute();
        setMuted(nextMuted);
        saveMuted(nextMuted);
      } else if ((code === 'Space' || code === 'Enter') && !event.repeat) {
        if (phase !== 'playing') {
          event.preventDefault();
          sound.unlock();
          sound.playUiClick();
          sound.startMusic(0.24);
          setIsNewHighScore(false);
          setScoreSaved(false);
          engine.startGame();
        }
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'ArrowLeft' || event.code === 'KeyA') {
        engine.setLeftHeld(false);
      } else if (event.code === 'ArrowRight' || event.code === 'KeyD') {
        engine.setRightHeld(false);
      }
    };

    const handleWindowBlur = () => {
      activePointerIdRef.current = null;
      engine.clearInputs();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    let frameId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      engine.step(dt);
      frameId = window.requestAnimationFrame(loop);
    };

    frameId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(frameId);
      motionQuery.removeEventListener('change', handleMotionChange);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      sound.dispose();
      soundRef.current = null;
      engineRef.current = null;
    };
  }, []);

  const handlePointerDown = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current;
    if (!engine || engine.getPhase() !== 'playing') {
      return;
    }
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== event.pointerId) {
      return;
    }
    soundRef.current?.unlock();
    activePointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    engine.setPointerX(event.clientX);
  }, []);

  const handlePointerMove = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current;
    if (!engine || engine.getPhase() !== 'playing') {
      return;
    }
    if (activePointerIdRef.current === event.pointerId) {
      engine.setPointerX(event.clientX);
    }
  }, []);

  const handlePointerUpOrCancel = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== event.pointerId) {
      return;
    }
    activePointerIdRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    engineRef.current?.releasePointer();
  }, []);

  const isPlaying = hud.phase === 'playing';
  const isTitle = hud.phase === 'title';
  const isWin = hud.phase === 'win';
  const isLose = hud.phase === 'lose';
  const activeConfig = DIFFICULTY_CONFIGS[difficulty];

  const activePowerUpItems = [
    {
      key: 'magnet' as const,
      label: 'Magnet',
      remaining: hud.activePowerUps.magnet,
      duration: POWERUP_DURATIONS.magnet,
      colorClass: 'bg-emerald-400',
      textClass: 'text-emerald-200',
      Icon: Magnet,
    },
    {
      key: 'shield' as const,
      label: 'Shield',
      remaining: hud.activePowerUps.shield,
      duration: POWERUP_DURATIONS.shield,
      colorClass: 'bg-sky-400',
      textClass: 'text-sky-200',
      Icon: Shield,
    },
    {
      key: 'wide' as const,
      label: 'Wide',
      remaining: hud.activePowerUps.wide,
      duration: POWERUP_DURATIONS.wide,
      colorClass: 'bg-purple-400',
      textClass: 'text-purple-200',
      Icon: Expand,
    },
    {
      key: 'slow' as const,
      label: 'Slow',
      remaining: hud.activePowerUps.slow,
      duration: POWERUP_DURATIONS.slow,
      colorClass: 'bg-amber-400',
      textClass: 'text-amber-200',
      Icon: Clock,
    },
  ].filter((item) => item.remaining > 0.05);

  return (
    <main className="relative h-dvh w-screen overflow-hidden select-none bg-[#050b18] text-slate-100">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        aria-label="Star Catcher game canvas"
        className="block h-full w-full touch-none"
      />

      {/* Persistent Audio Mute Toggle during active play & title */}
      {isPlaying && (
        <header className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] sm:px-7">
          <div className="flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-baseline gap-2">
              <span className="text-xs font-medium tracking-wide text-slate-300 sm:text-sm">
                Score
              </span>
              <span
                className="text-lg font-bold tracking-tight text-amber-200 tabular-nums sm:text-2xl"
                aria-live="polite"
              >
                {hud.score}
                <span className="ml-1 text-xs font-normal text-slate-400 sm:text-base">
                  / {hud.targetScore}
                </span>
              </span>
              <span className="hidden text-xs text-slate-400 sm:inline">
                · {DIFFICULTY_CONFIGS[hud.difficulty].label}
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <div
                className="flex items-center gap-1.5"
                aria-label={`Lives remaining: ${hud.lives}`}
              >
                <div className="flex items-center gap-0.5 sm:gap-1">
                  {Array.from({ length: Math.max(hud.lives, hud.maxLives) }, (_, index) => (
                    <HeartIcon key={index} filled={index < hud.lives} />
                  ))}
                </div>
                <span className="text-xs font-semibold text-slate-200 tabular-nums sm:text-sm">
                  {hud.lives}
                </span>
              </div>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                aria-pressed={muted}
                className="pointer-events-auto inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-500/35 bg-slate-950/45 text-slate-200 transition-colors hover:bg-slate-800/75 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-200 shrink-0"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {activePowerUpItems.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              {activePowerUpItems.map(({ key, label, remaining, duration, colorClass, textClass, Icon }) => {
                const pct = Math.max(0, Math.min(100, (remaining / duration) * 100));
                return (
                  <div
                    key={key}
                    className={`flex items-center gap-1.5 text-xs font-medium ${textClass}`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{label}</span>
                    <div className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-800/90">
                      <div
                        className={`h-full rounded-full ${colorClass} transition-all duration-100`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-6 text-[11px] tabular-nums opacity-85">
                      {Math.ceil(remaining)}s
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </header>
      )}

      {isTitle && (
        <section className="absolute inset-0 flex flex-col items-center justify-center overflow-y-auto px-5 py-6 text-center">
          <div className="flex w-full max-w-md flex-col items-center">
            {/* Compact quiet utility actions */}
            <div className="flex items-center justify-center gap-3 text-xs text-slate-300 tabular-nums">
              <span>Best {highScore}</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <button
                type="button"
                onClick={() => {
                  soundRef.current?.unlock();
                  soundRef.current?.playUiClick();
                  setShowLeaderboard(true);
                }}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-2 text-amber-200 transition-colors hover:bg-slate-800/60 hover:text-amber-100 focus-visible:outline-2 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
              >
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Leaderboard</span>
              </button>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute music and sound effects' : 'Mute music and sound effects'}
                aria-pressed={muted}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-2 text-slate-200 transition-colors hover:bg-slate-800/60 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
              >
                {muted ? (
                  <>
                    <VolumeX className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>Muted</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-amber-200" aria-hidden="true" />
                    <span>Sound On</span>
                  </>
                )}
              </button>
            </div>

            <h1 className="mt-4 text-[clamp(2.4rem,8vw,4rem)] font-bold leading-none tracking-tight text-amber-50 text-balance">
              Star Catcher
            </h1>

            <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-200 sm:text-base">
              Catch {activeConfig.targetScore} stars before you lose {activeConfig.startingLives}{' '}
              lives.
            </p>

            {/* Difficulty selector */}
            <div
              className="mt-5 flex w-full max-w-xs items-center gap-1 rounded-lg bg-slate-900/80 p-1 ring-1 ring-slate-700/60"
              role="group"
              aria-label="Difficulty level"
            >
              {DIFFICULTY_ORDER.map((level) => {
                const selected = difficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => handleSelectDifficulty(level)}
                    aria-pressed={selected}
                    className={`min-h-10 flex-1 cursor-pointer rounded-md px-3 py-1.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-200 ${
                      selected
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {DIFFICULTY_CONFIGS[level].label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-slate-400">{activeConfig.description}</p>

            {/* Compact legend without pill enclosures */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-300 sm:text-sm">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <NormalStarGlyph />
                <span>Star +1</span>
              </span>
              <span aria-hidden="true" className="hidden text-slate-600 sm:inline">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <BonusStarGlyph />
                <span>Bonus +3</span>
              </span>
              <span aria-hidden="true" className="hidden text-slate-600 sm:inline">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <MeteorGlyph />
                <span>Meteor -1</span>
              </span>
              <span aria-hidden="true" className="hidden text-slate-600 sm:inline">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <HeartIcon filled />
                <span>Life +1</span>
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-400">
              Power-ups: Magnet · Shield · Wide Catcher · Slow Motion
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartOrRestart}
                className="min-h-12 min-w-44 cursor-pointer rounded-lg bg-amber-400 px-8 py-3 text-base font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-300 active:bg-amber-500 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
              >
                Start
              </button>
              <PWAInstallButton />
            </div>

            <p className="mt-5 text-xs tracking-wide text-slate-400 sm:text-sm">
              Arrow keys or A / D to move · Drag on touch · M to mute
            </p>
          </div>
        </section>
      )}

      {(isWin || isLose) && (
        <section className="absolute inset-0 flex flex-col items-center justify-center overflow-y-auto bg-[#050b18]/70 px-5 py-6 text-center backdrop-blur-[2px]">
          <div className="flex w-full max-w-sm flex-col items-center">
            <h2
              className={`text-[clamp(2.2rem,7vw,3.15rem)] font-bold leading-tight tracking-tight text-balance ${
                isWin ? 'text-amber-200' : 'text-rose-200'
              }`}
            >
              {isWin ? 'You Win' : 'Game Over'}
            </h2>

            <p className="mt-2 text-lg text-slate-200 tabular-nums">
              Score <span className="font-bold text-white">{hud.score}</span>
              <span className="text-slate-400"> / {hud.targetScore}</span>
              <span className="ml-2 text-sm text-slate-400">
                · {DIFFICULTY_CONFIGS[hud.difficulty].label}
              </span>
            </p>

            <p className="mt-1 text-sm text-slate-300 tabular-nums">
              {isNewHighScore ? (
                <span className="font-semibold text-amber-300">
                  New high score: {highScore}
                </span>
              ) : (
                <span>Best score: {highScore}</span>
              )}
              {isWin ? (
                <span>
                  {' '}
                  · {hud.lives} {hud.lives === 1 ? 'life' : 'lives'} left
                </span>
              ) : null}
            </p>

            {/* Save score to local leaderboard */}
            {scoreSaved ? (
              <p className="mt-5 text-sm font-medium text-emerald-300">
                Score saved to leaderboard
              </p>
            ) : (
              <form
                onSubmit={handleSaveLeaderboard}
                className="mt-5 flex w-full items-center gap-2"
              >
                <label htmlFor="player-name-input" className="sr-only">
                  Player name
                </label>
                <input
                  id="player-name-input"
                  type="text"
                  maxLength={20}
                  value={playerName}
                  onChange={(event) => setPlayerName(event.target.value)}
                  placeholder="Your name"
                  className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-600/80 bg-slate-900/90 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-300 focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-11 cursor-pointer rounded-lg border border-amber-300/50 bg-amber-400/20 px-4 py-2 text-sm font-semibold text-amber-100 transition-colors hover:bg-amber-400/30 focus-visible:outline-2 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
                >
                  Save Score
                </button>
              </form>
            )}

            {/* Quick difficulty switcher before restart */}
            <div
              className="mt-5 flex w-full items-center gap-1 rounded-lg bg-slate-900/80 p-1 ring-1 ring-slate-700/60"
              role="group"
              aria-label="Choose difficulty for next round"
            >
              {DIFFICULTY_ORDER.map((level) => {
                const selected = difficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => handleSelectDifficulty(level)}
                    aria-pressed={selected}
                    className={`min-h-10 flex-1 cursor-pointer rounded-md px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      selected
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {DIFFICULTY_CONFIGS[level].label}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex w-full items-center gap-2.5">
              <button
                type="button"
                onClick={handleStartOrRestart}
                className="min-h-12 flex-1 cursor-pointer rounded-lg bg-amber-400 px-6 py-3 text-base font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-300 active:bg-amber-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={() => {
                  soundRef.current?.unlock();
                  soundRef.current?.playUiClick();
                  setShowLeaderboard(true);
                }}
                className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-600/80 bg-slate-900/75 px-4 py-3 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
              >
                <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <span>Scores</span>
              </button>
            </div>

            <div className="mt-4 flex items-center gap-4 text-xs text-slate-400">
              <button
                type="button"
                onClick={handleReturnToTitle}
                className="cursor-pointer underline-offset-4 transition-colors hover:text-slate-200 hover:underline"
              >
                Back to Title
              </button>
              <span aria-hidden="true">·</span>
              <span>Space or Enter to restart</span>
            </div>
          </div>
        </section>
      )}

      {showLeaderboard && (
        <LeaderboardModal
          entries={leaderboard}
          highScore={highScore}
          onClose={() => setShowLeaderboard(false)}
          onClear={handleClearLeaderboard}
        />
      )}

      <OfflineIndicator />
    </main>
  );
}
