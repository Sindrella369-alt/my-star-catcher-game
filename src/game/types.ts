export type GamePhase = 'title' | 'playing' | 'win' | 'lose';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type PowerUpKind = 'magnet' | 'shield' | 'wide' | 'slow' | 'heart';

export type ItemKind = 'star' | 'bonus' | 'meteor' | PowerUpKind;

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  targetScore: number;
  startingLives: number;
  maxLives: number;
  fallDurationStart: number;
  fallDurationEnd: number;
  spawnIntervalMinStart: number;
  spawnIntervalMaxStart: number;
  spawnIntervalMinEnd: number;
  spawnIntervalMaxEnd: number;
  meteorChanceStart: number;
  meteorChanceEnd: number;
  maxActiveMeteors: number;
  maxActiveItems: [number, number, number]; // early, mid, late
  powerUpChance: number;
  heartChance: number;
  bonusChance: number;
  scoreMultiplier: number;
  description: string;
}

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    targetScore: 25,
    startingLives: 4,
    maxLives: 5,
    fallDurationStart: 3.6,
    fallDurationEnd: 2.45,
    spawnIntervalMinStart: 1.22,
    spawnIntervalMaxStart: 1.56,
    spawnIntervalMinEnd: 0.78,
    spawnIntervalMaxEnd: 1.05,
    meteorChanceStart: 0.1,
    meteorChanceEnd: 0.19,
    maxActiveMeteors: 1,
    maxActiveItems: [3, 3, 4],
    powerUpChance: 0.11,
    heartChance: 0.055,
    bonusChance: 0.17,
    scoreMultiplier: 1,
    description: '4 lives · Target 25 · Relaxed pace',
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    targetScore: 30,
    startingLives: 3,
    maxLives: 5,
    fallDurationStart: 3.05,
    fallDurationEnd: 1.9,
    spawnIntervalMinStart: 1.05,
    spawnIntervalMaxStart: 1.38,
    spawnIntervalMinEnd: 0.63,
    spawnIntervalMaxEnd: 0.88,
    meteorChanceStart: 0.17,
    meteorChanceEnd: 0.3,
    maxActiveMeteors: 2,
    maxActiveItems: [3, 4, 5],
    powerUpChance: 0.095,
    heartChance: 0.045,
    bonusChance: 0.15,
    scoreMultiplier: 1,
    description: '3 lives · Target 30 · Classic speed',
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    targetScore: 40,
    startingLives: 3,
    maxLives: 4,
    fallDurationStart: 2.45,
    fallDurationEnd: 1.48,
    spawnIntervalMinStart: 0.86,
    spawnIntervalMaxStart: 1.14,
    spawnIntervalMinEnd: 0.48,
    spawnIntervalMaxEnd: 0.68,
    meteorChanceStart: 0.24,
    meteorChanceEnd: 0.38,
    maxActiveMeteors: 3,
    maxActiveItems: [4, 5, 6],
    powerUpChance: 0.085,
    heartChance: 0.04,
    bonusChance: 0.14,
    scoreMultiplier: 1,
    description: '3 lives · Target 40 · Fast meteors',
  },
};

export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'medium', 'hard'];

export interface ActivePowerUpStatus {
  magnet: number; // remaining seconds
  shield: number; // remaining seconds (also breaks on 1 meteor hit)
  wide: number;   // remaining seconds
  slow: number;   // remaining seconds
}

export interface HudSnapshot {
  phase: GamePhase;
  difficulty: Difficulty;
  score: number;
  targetScore: number;
  lives: number;
  maxLives: number;
  streak: number;
  activePowerUps: ActivePowerUpStatus;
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
  tint: string;
}

export interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
}

export interface SparkleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  shape: 'dot' | 'diamond' | 'ring';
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

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  targetScore: number;
  difficulty: Difficulty;
  outcome: 'win' | 'lose';
  date: string;
}

export const POWERUP_DURATIONS = {
  magnet: 7,
  shield: 14,
  wide: 8,
  slow: 6,
} as const;

export const GAME_CONFIG = {
  targetScore: 30,
  startingLives: 3,
  normalStarPoints: 1,
  bonusStarPoints: 3,
  extraLifeFullScore: 2,
  maxDeltaSeconds: 0.05,
  spawnMarginMin: 30,
  maxSpawnCorridorWidth: 940,
  hudSafeTop: 72,
} as const;
