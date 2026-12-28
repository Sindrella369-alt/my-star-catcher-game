/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StarCatcherEngine } from './game/engine';
import { GAME_CONFIG, HudSnapshot } from './game/types';

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill={filled ? '#fb7185' : 'none'}
      stroke={filled ? '#fda4af' : 'rgba(226, 232, 240, 0.35)'}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  );
}

function NormalStarGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="#fde047" stroke="#f59e0b" strokeWidth="1.5" aria-hidden="true">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function BonusStarGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="#a5f3fc" stroke="#06b6d4" strokeWidth="1.5" aria-hidden="true">
      <polygon points="12 2 14.8 9.2 22 12 14.8 14.8 12 22 9.2 14.8 2 12 9.2 9.2 12 2" />
    </svg>
  );
}

function MeteorGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="#450a0a" stroke="#ef4444" strokeWidth="2" aria-hidden="true">
      <polygon points="12 2 17 5 21 10 19 16 14 21 8 20 3 15 4 8 8 4" />
      <line x1="9" y1="9" x2="15" y2="15" stroke="#fca5a5" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="15" y1="9" x2="9" y2="15" stroke="#fca5a5" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<StarCatcherEngine | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const [hud, setHud] = useState<HudSnapshot>({
    phase: 'title',
    score: 0,
    lives: GAME_CONFIG.startingLives,
  });

  const handleStartOrRestart = useCallback(() => {
    engineRef.current?.startGame();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const engine = new StarCatcherEngine(canvas, setHud, motionQuery.matches);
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
      } else if ((code === 'Space' || code === 'Enter') && !event.repeat) {
        if (phase !== 'playing') {
          event.preventDefault();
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

      {isPlaying && (
        <header className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-4 px-5 py-4 sm:px-8 sm:py-5">
          <div className="flex items-baseline gap-2.5">
            <span className="text-xs font-medium tracking-wide text-slate-300 sm:text-sm">
              Score
            </span>
            <span
              className="text-xl font-bold tracking-tight text-amber-200 tabular-nums sm:text-2xl"
              aria-live="polite"
            >
              {hud.score}
              <span className="ml-1 text-sm font-normal text-slate-400 sm:text-base">
                / {GAME_CONFIG.targetScore}
              </span>
            </span>
          </div>

          <div
            className="flex items-center gap-2.5"
            aria-label={`Lives remaining: ${hud.lives} of ${GAME_CONFIG.startingLives}`}
          >
            <span className="text-xs font-medium tracking-wide text-slate-300 sm:text-sm">
              Lives
            </span>
            <div className="flex items-center gap-1">
              {Array.from({ length: GAME_CONFIG.startingLives }, (_, index) => (
                <HeartIcon key={index} filled={index < hud.lives} />
              ))}
            </div>
            <span className="text-sm font-semibold text-slate-200 tabular-nums sm:text-base">
              {hud.lives}
            </span>
          </div>
        </header>
      )}

      {isTitle && (
        <section className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <div className="flex w-full max-w-md flex-col items-center">
            <h1 className="text-[clamp(2.5rem,7vw,4rem)] font-bold leading-none tracking-tight text-amber-50 text-balance">
              Star Catcher
            </h1>

            <p className="mt-4 max-w-sm text-base leading-relaxed text-slate-200 sm:text-lg">
              Catch {GAME_CONFIG.targetScore} stars before you lose {GAME_CONFIG.startingLives} lives.
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-slate-300">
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
                <span>Meteor -1 life</span>
              </span>
            </div>

            <button
              type="button"
              onClick={handleStartOrRestart}
              className="mt-9 min-h-12 min-w-44 cursor-pointer rounded-lg bg-amber-400 px-8 py-3 text-base font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-300 active:bg-amber-500 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
            >
              Start
            </button>

            <p className="mt-5 text-xs tracking-wide text-slate-400 sm:text-sm">
              Arrow keys or A / D to move · Drag on touch
            </p>
          </div>
        </section>
      )}

      {(isWin || isLose) && (
        <section className="absolute inset-0 flex flex-col items-center justify-center bg-[#050b18]/65 px-6 text-center backdrop-blur-[2px]">
          <div className="flex w-full max-w-sm flex-col items-center">
            <h2
              className={`text-[clamp(2.25rem,6vw,3.25rem)] font-bold leading-tight tracking-tight text-balance ${
                isWin ? 'text-amber-200' : 'text-rose-200'
              }`}
            >
              {isWin ? 'You Win' : 'Game Over'}
            </h2>

            <p className="mt-3 text-lg text-slate-200 tabular-nums">
              Score <span className="font-bold text-white">{hud.score}</span>
              <span className="text-slate-400"> / {GAME_CONFIG.targetScore}</span>
            </p>

            <p className="mt-1.5 text-sm text-slate-400">
              {isWin
                ? `Finished with ${hud.lives} ${hud.lives === 1 ? 'life' : 'lives'} remaining.`
                : `You were ${GAME_CONFIG.targetScore - hud.score} ${
                    GAME_CONFIG.targetScore - hud.score === 1 ? 'point' : 'points'
                  } away from ${GAME_CONFIG.targetScore}.`}
            </p>

            <button
              type="button"
              onClick={handleStartOrRestart}
              className="mt-8 min-h-12 min-w-44 cursor-pointer rounded-lg bg-amber-400 px-8 py-3 text-base font-semibold text-slate-950 transition-colors duration-150 hover:bg-amber-300 active:bg-amber-500 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-amber-200 whitespace-nowrap shrink-0"
            >
              Restart
            </button>

            <p className="mt-4 text-xs tracking-wide text-slate-400 sm:text-sm">
              Press Space or Enter to restart
            </p>
          </div>
        </section>
      )}
    </main>
  );
}
