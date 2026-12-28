export type GamePhase = 'title' | 'playing' | 'win' | 'lose';

export type ItemKind = 'star' | 'bonus' | 'meteor';

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  lives: number;
}

export interface FallingItem {
  id: number;
  kind: ItemKind;
  x: number;
  y: number;
  radius: number;
  vy: number;
  rotation: number;
  rotationSpeed: number;
  wobblePhase: number;
  vertices?: number[]; // Normalized radial multipliers for jagged meteor silhouette
}

export interface BgStar {
  nx: number; // Normalized 0..1 position
  ny: number;
  size: number;
  alpha: number;
  twinkleSpeed: number;
  twinkleOffset: number;
}

export interface FeedbackRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

export interface FloatingPop {
  x: number;
  y: number;
  vy: number;
  text: string;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
}

export const GAME_CONFIG = {
  targetScore: 30,
  startingLives: 3,
  normalStarPoints: 1,
  bonusStarPoints: 3,
  maxDeltaSeconds: 0.05,
  spawnMarginMin: 30,
  maxSpawnCorridorWidth: 940,
  hudSafeTop: 72,
} as const;
