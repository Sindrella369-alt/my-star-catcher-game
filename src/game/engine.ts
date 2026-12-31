import {
  ActivePowerUpStatus,
  BgStar,
  DIFFICULTY_CONFIGS,
  Difficulty,
  FallingItem,
  FeedbackRing,
  FloatingPop,
  GAME_CONFIG,
  GamePhase,
  HudSnapshot,
  ItemKind,
  POWERUP_DURATIONS,
  PowerUpKind,
  ShootingStar,
  SparkleParticle,
} from './types';

export interface EngineCallbacks {
  onHudChange: (snapshot: HudSnapshot) => void;
  onStarCatch?: (streak: number) => void;
  onBonusCatch?: () => void;
  onPowerUp?: (kind: PowerUpKind) => void;
  onExtraLife?: () => void;
  onShieldBlock?: () => void;
  onStarMiss?: () => void;
  onMeteorHit?: () => void;
  onWin?: (score: number, difficulty: Difficulty) => void;
  onLose?: (score: number, difficulty: Difficulty) => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function isPowerUpKind(kind: ItemKind): kind is PowerUpKind {
  return (
    kind === 'magnet' ||
    kind === 'shield' ||
    kind === 'wide' ||
    kind === 'slow' ||
    kind === 'heart'
  );
}

function createMeteorVertices(points = 9): number[] {
  const vertices: number[] = [];
  for (let i = 0; i < points; i += 1) {
    const base = i % 2 === 0 ? 1.07 : 0.78;
    vertices.push(base + randomBetween(-0.1, 0.1));
  }
  return vertices;
}

function createBackgroundStars(count = 86): BgStar[] {
  const tints = [
    '241, 245, 249', // crisp white-slate
    '254, 243, 199', // warm starlight
    '186, 230, 253', // cool sky tint
    '224, 231, 255', // pale indigo
  ];
  const stars: BgStar[] = [];
  for (let i = 0; i < count; i += 1) {
    const isBright = Math.random() < 0.16;
    stars.push({
      nx: Math.random(),
      ny: Math.random() * 0.92,
      size: isBright ? randomBetween(1.8, 2.7) : randomBetween(0.65, 1.55),
      alpha: isBright ? randomBetween(0.55, 0.95) : randomBetween(0.2, 0.7),
      twinkleSpeed: randomBetween(0.8, 2.8),
      twinkleOffset: randomBetween(0, Math.PI * 2),
      tint: tints[Math.floor(Math.random() * tints.length)],
    });
  }
  return stars;
}

export class StarCatcherEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;
  private reducedMotion: boolean;

  private width = 800;
  private height = 600;
  private dpr = 1;

  private phase: GamePhase = 'title';
  private difficulty: Difficulty = 'medium';
  private score = 0;
  private lives: number = DIFFICULTY_CONFIGS.medium.startingLives;
  private streak = 0;

  private baseCatcherWidth = 96;
  private currentCatcherWidth = 96;
  private catcherX = 400;
  private catcherVx = 0;
  private catcherHeight = 24;
  private catcherBounce = 0;
  private catcherGlow = 0;
  private catcherGlowColor = '254, 240, 138';

  private activePowerUps: ActivePowerUpStatus = {
    magnet: 0,
    shield: 0,
    wide: 0,
    slow: 0,
  };
  private powerUpHudSyncTimer = 0;

  private leftHeld = false;
  private rightHeld = false;
  private pointerTargetX: number | null = null;

  private items: FallingItem[] = [];
  private rings: FeedbackRing[] = [];
  private particles: SparkleParticle[] = [];
  private pops: FloatingPop[] = [];
  private bgStars: BgStar[];
  private shootingStars: ShootingStar[] = [];
  private shootingStarTimer = 3.2;

  private nextItemId = 1;
  private spawnTimer = 0.55;
  private lastStarX: number | null = null;
  private elapsed = 0;
  private hurtFlash = 0;
  private bonusFlash = 0;
  private screenShake = 0;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: EngineCallbacks,
    reducedMotion: boolean,
    initialDifficulty: Difficulty = 'medium'
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context.');
    }
    this.ctx = context;
    this.callbacks = callbacks;
    this.reducedMotion = reducedMotion;
    this.difficulty = initialDifficulty;
    this.lives = DIFFICULTY_CONFIGS[initialDifficulty].startingLives;
    this.bgStars = createBackgroundStars();

    this.resize(window.innerWidth, window.innerHeight);
    this.emitHud();
  }

  public setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
  }

  public setDifficulty(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    if (this.phase !== 'playing') {
      this.lives = DIFFICULTY_CONFIGS[difficulty].startingLives;
      this.emitHud();
    }
  }

  public getDifficulty(): Difficulty {
    return this.difficulty;
  }

  public resize(cssWidth: number, cssHeight: number): void {
    const safeWidth = Math.max(320, cssWidth);
    const safeHeight = Math.max(360, cssHeight);
    const prevWidth = this.width;

    this.width = safeWidth;
    this.height = safeHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(safeWidth * this.dpr);
    this.canvas.height = Math.round(safeHeight * this.dpr);
    this.canvas.style.width = `${safeWidth}px`;
    this.canvas.style.height = `${safeHeight}px`;

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    this.baseCatcherWidth = clamp(safeWidth * 0.145, 78, 114);
    this.currentCatcherWidth =
      this.activePowerUps.wide > 0 ? this.baseCatcherWidth * 1.42 : this.baseCatcherWidth;
    this.catcherHeight = clamp(this.baseCatcherWidth * 0.24, 20, 27);

    if (prevWidth > 0) {
      const ratio = this.catcherX / prevWidth;
      this.catcherX = this.clampCatcherX(ratio * safeWidth);
    } else {
      this.catcherX = safeWidth / 2;
    }

    if (this.pointerTargetX !== null) {
      this.pointerTargetX = this.clampCatcherX(this.pointerTargetX);
    }
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public startGame(difficulty?: Difficulty): void {
    if (difficulty) {
      this.difficulty = difficulty;
    }
    const config = DIFFICULTY_CONFIGS[this.difficulty];

    this.phase = 'playing';
    this.score = 0;
    this.lives = config.startingLives;
    this.streak = 0;
    this.items = [];
    this.rings = [];
    this.particles = [];
    this.pops = [];
    this.activePowerUps = {
      magnet: 0,
      shield: 0,
      wide: 0,
      slow: 0,
    };
    this.powerUpHudSyncTimer = 0;
    this.currentCatcherWidth = this.baseCatcherWidth;
    this.spawnTimer = 0.45;
    this.lastStarX = this.width / 2;
    this.hurtFlash = 0;
    this.bonusFlash = 0;
    this.screenShake = 0;
    this.catcherBounce = 0;
    this.catcherGlow = 0;
    this.catcherVx = 0;
    this.catcherX = this.width / 2;
    this.pointerTargetX = null;

    this.emitHud();
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.clearInputs();
    this.items = [];
    this.activePowerUps = {
      magnet: 0,
      shield: 0,
      wide: 0,
      slow: 0,
    };
    this.currentCatcherWidth = this.baseCatcherWidth;
    this.score = 0;
    this.streak = 0;
    this.lives = DIFFICULTY_CONFIGS[this.difficulty].startingLives;
    this.emitHud();
  }

  public setLeftHeld(held: boolean): void {
    this.leftHeld = held;
    if (held) {
      this.pointerTargetX = null;
    }
  }

  public setRightHeld(held: boolean): void {
    this.rightHeld = held;
    if (held) {
      this.pointerTargetX = null;
    }
  }

  public clearInputs(): void {
    this.leftHeld = false;
    this.rightHeld = false;
    this.pointerTargetX = null;
  }

  public setPointerX(clientX: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    this.pointerTargetX = this.clampCatcherX(x);
  }

  public releasePointer(): void {
    this.pointerTargetX = null;
  }

  public step(rawDeltaSeconds: number): void {
    const dt = clamp(rawDeltaSeconds, 0, GAME_CONFIG.maxDeltaSeconds);
    this.elapsed += dt;

    // Fade feedback effects across all states so win/lose screens settle gracefully
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.6);
    this.bonusFlash = Math.max(0, this.bonusFlash - dt * 2.4);
    this.screenShake = Math.max(0, this.screenShake - dt * 3.8);
    this.catcherBounce = Math.max(0, this.catcherBounce - dt * 5.2);
    this.catcherGlow = Math.max(0, this.catcherGlow - dt * 3.1);

    this.updateShootingStars(dt);
    this.updateRings(dt);
    this.updateParticles(dt);
    this.updatePops(dt);

    if (this.phase === 'playing') {
      this.updatePowerUps(dt);
      this.updateCatcher(dt);
      this.updateSpawner(dt);
      this.updateItems(dt);
    }

    this.render();
  }

  private emitHud(): void {
    const config = DIFFICULTY_CONFIGS[this.difficulty];
    this.callbacks.onHudChange({
      phase: this.phase,
      difficulty: this.difficulty,
      score: this.score,
      targetScore: config.targetScore,
      lives: this.lives,
      maxLives: config.maxLives,
      streak: this.streak,
      activePowerUps: { ...this.activePowerUps },
    });
  }

  private getCatcherY(): number {
    const bottomPadding = clamp(this.height * 0.09, 44, 70);
    return this.height - bottomPadding;
  }

  private getCatcherHalfWidth(): number {
    return this.currentCatcherWidth * 0.5;
  }

  private clampCatcherX(x: number): number {
    const margin = this.getCatcherHalfWidth() + 10;
    return clamp(x, margin, Math.max(margin, this.width - margin));
  }

  private getSpawnBounds(): { minX: number; maxX: number; span: number } {
    const margin = Math.max(GAME_CONFIG.spawnMarginMin, this.baseCatcherWidth * 0.42);
    const fullMin = margin;
    const fullMax = Math.max(margin, this.width - margin);
    const fullSpan = fullMax - fullMin;
    const targetSpan = Math.min(fullSpan, GAME_CONFIG.maxSpawnCorridorWidth);
    const center = this.width * 0.5;
    return {
      minX: center - targetSpan * 0.5,
      maxX: center + targetSpan * 0.5,
      span: targetSpan,
    };
  }

  private getDifficultyProgress(): number {
    const target = DIFFICULTY_CONFIGS[this.difficulty].targetScore;
    return clamp(this.score / target, 0, 1);
  }

  private updatePowerUps(dt: number): void {
    const hadAny =
      this.activePowerUps.magnet > 0 ||
      this.activePowerUps.shield > 0 ||
      this.activePowerUps.wide > 0 ||
      this.activePowerUps.slow > 0;

    let expired = false;
    if (this.activePowerUps.magnet > 0) {
      this.activePowerUps.magnet = Math.max(0, this.activePowerUps.magnet - dt);
      if (this.activePowerUps.magnet === 0) expired = true;
    }
    if (this.activePowerUps.shield > 0) {
      this.activePowerUps.shield = Math.max(0, this.activePowerUps.shield - dt);
      if (this.activePowerUps.shield === 0) expired = true;
    }
    if (this.activePowerUps.wide > 0) {
      this.activePowerUps.wide = Math.max(0, this.activePowerUps.wide - dt);
      if (this.activePowerUps.wide === 0) expired = true;
    }
    if (this.activePowerUps.slow > 0) {
      this.activePowerUps.slow = Math.max(0, this.activePowerUps.slow - dt);
      if (this.activePowerUps.slow === 0) expired = true;
    }

    // Smoothly animate catcher width toward target width
    const targetWidth =
      this.activePowerUps.wide > 0
        ? Math.min(this.baseCatcherWidth * 1.42, this.width * 0.38)
        : this.baseCatcherWidth;
    this.currentCatcherWidth += (targetWidth - this.currentCatcherWidth) * (1 - Math.exp(-10 * dt));
    this.catcherX = this.clampCatcherX(this.catcherX);

    if (hadAny) {
      this.powerUpHudSyncTimer += dt;
      if (expired || this.powerUpHudSyncTimer >= 0.12) {
        this.powerUpHudSyncTimer = 0;
        this.emitHud();
      }
    }
  }

  private updateCatcher(dt: number): void {
    const prevX = this.catcherX;
    const dir = (this.rightHeld ? 1 : 0) - (this.leftHeld ? 1 : 0);

    if (dir !== 0) {
      const { span } = this.getSpawnBounds();
      const speed = clamp(span * 0.94, 440, 720);
      this.catcherX = this.clampCatcherX(this.catcherX + dir * speed * dt);
    } else if (this.pointerTargetX !== null) {
      const followRate = 1 - Math.exp(-26 * dt);
      const nextX = this.catcherX + (this.pointerTargetX - this.catcherX) * followRate;
      this.catcherX = this.clampCatcherX(nextX);
    }

    const instantVx = dt > 0 ? (this.catcherX - prevX) / dt : 0;
    this.catcherVx += (instantVx - this.catcherVx) * (1 - Math.exp(-16 * dt));
  }

  private updateSpawner(dt: number): void {
    const config = DIFFICULTY_CONFIGS[this.difficulty];
    const t = this.getDifficultyProgress();
    const maxActiveItems =
      t < 0.28 ? config.maxActiveItems[0] : t < 0.68 ? config.maxActiveItems[1] : config.maxActiveItems[2];

    // Slightly relax spawn rate during Slow Motion so screen never crowds
    const rateMultiplier = this.activePowerUps.slow > 0 ? 0.72 : 1;
    this.spawnTimer -= dt * rateMultiplier;
    if (this.spawnTimer > 0) {
      return;
    }

    if (this.items.length < maxActiveItems) {
      this.spawnItem(t);
    }

    const minInterval =
      config.spawnIntervalMinStart + (config.spawnIntervalMinEnd - config.spawnIntervalMinStart) * t;
    const maxInterval =
      config.spawnIntervalMaxStart + (config.spawnIntervalMaxEnd - config.spawnIntervalMaxStart) * t;
    this.spawnTimer = randomBetween(minInterval, maxInterval);
  }

  private pickItemKind(t: number): ItemKind {
    const config = DIFFICULTY_CONFIGS[this.difficulty];

    // Keep the opening couple of points inviting
    if (this.score < 2 && this.items.every((item) => item.kind !== 'meteor')) {
      return Math.random() < config.bonusChance ? 'bonus' : 'star';
    }

    const activeMeteors = this.items.filter((item) => item.kind === 'meteor').length;
    const hasActivePowerUpOnScreen = this.items.some((item) => isPowerUpKind(item.kind));
    const meteorChance =
      config.meteorChanceStart + (config.meteorChanceEnd - config.meteorChanceStart) * t;

    const roll = Math.random();

    // Extra life heart spawns slightly more often when player is wounded
    if (!hasActivePowerUpOnScreen && this.score >= 3) {
      const heartBonus = this.lives < config.startingLives ? 1.55 : 0.7;
      const heartProb = config.heartChance * heartBonus;
      if (roll < heartProb) {
        return 'heart';
      }
      if (roll < heartProb + config.powerUpChance) {
        const pool: PowerUpKind[] = ['magnet', 'shield', 'wide', 'slow'];
        return pool[Math.floor(Math.random() * pool.length)];
      }
    }

    const adjustedRoll = Math.random();
    if (adjustedRoll < meteorChance && activeMeteors < config.maxActiveMeteors) {
      return 'meteor';
    }
    if (adjustedRoll < meteorChance + config.bonusChance) {
      return 'bonus';
    }
    return 'star';
  }

  private spawnItem(t: number): void {
    const config = DIFFICULTY_CONFIGS[this.difficulty];
    const kind = this.pickItemKind(t);
    const bounds = this.getSpawnBounds();
    const catcherY = this.getCatcherY();

    const baseDuration =
      config.fallDurationStart + (config.fallDurationEnd - config.fallDurationStart) * t;
    const kindSpeedMultiplier =
      kind === 'bonus'
        ? 1.16
        : kind === 'meteor'
          ? 1.07
          : isPowerUpKind(kind)
            ? 0.94
            : 1.0;

    const travelHeight = Math.max(260, catcherY + 40);
    const vy = (travelHeight / baseDuration) * kindSpeedMultiplier * randomBetween(0.94, 1.08);

    const radius =
      kind === 'star'
        ? clamp(this.width * 0.025, 14, 19)
        : kind === 'bonus'
          ? clamp(this.width * 0.02, 12, 15.5)
          : kind === 'meteor'
            ? clamp(this.width * 0.026, 15, 19.5)
            : clamp(this.width * 0.025, 15, 18.5);

    let spawnX = randomBetween(bounds.minX, bounds.maxX);
    const minSpacing = Math.max(66, this.baseCatcherWidth * 0.72);
    const maxStarJump = bounds.span * 0.68;

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate =
        kind !== 'meteor' && this.lastStarX !== null
          ? clamp(
              this.lastStarX + randomBetween(-maxStarJump, maxStarJump),
              bounds.minX,
              bounds.maxX
            )
          : randomBetween(bounds.minX, bounds.maxX);

      const crowdsTopItem = this.items.some(
        (existing) => existing.y < 140 && Math.abs(existing.x - candidate) < minSpacing
      );

      if (!crowdsTopItem) {
        spawnX = candidate;
        break;
      }
      spawnX = candidate;
    }

    if (kind === 'star' || kind === 'bonus') {
      this.lastStarX = spawnX;
    }

    this.items.push({
      id: this.nextItemId++,
      kind,
      x: spawnX,
      y: -radius - 12,
      radius,
      vy,
      rotation: isPowerUpKind(kind) ? 0 : randomBetween(0, Math.PI * 2),
      rotationSpeed:
        kind === 'star'
          ? randomBetween(-1.25, 1.25)
          : kind === 'bonus'
            ? randomBetween(2.3, 3.6) * (Math.random() < 0.5 ? 1 : -1)
            : kind === 'meteor'
              ? randomBetween(-2.2, 2.2)
              : 0,
      wobblePhase: randomBetween(0, Math.PI * 2),
      vertices: kind === 'meteor' ? createMeteorVertices() : undefined,
    });
  }

  private updateItems(dt: number): void {
    const catcherY = this.getCatcherY();
    const halfW = this.getCatcherHalfWidth();
    const halfH = this.catcherHeight * 0.5;
    const speedFactor = this.activePowerUps.slow > 0 ? 0.58 : 1;
    const magnetActive = this.activePowerUps.magnet > 0;
    const bounds = this.getSpawnBounds();
    const remaining: FallingItem[] = [];

    for (let i = 0; i < this.items.length; i += 1) {
      const item = this.items[i];
      item.y += item.vy * speedFactor * dt;
      item.rotation += item.rotationSpeed * speedFactor * dt;

      if (item.kind === 'bonus' && !this.reducedMotion) {
        item.x += Math.sin(this.elapsed * 4.5 + item.wobblePhase) * 14 * dt;
        item.x = clamp(item.x, bounds.minX, bounds.maxX);
      }

      if (isPowerUpKind(item.kind) && !this.reducedMotion) {
        item.x += Math.sin(this.elapsed * 2.8 + item.wobblePhase) * 12 * dt;
        item.x = clamp(item.x, bounds.minX, bounds.maxX);
      }

      // Magnet gently pulls stars and bonus stars toward the catcher (never meteors)
      if (magnetActive && (item.kind === 'star' || item.kind === 'bonus')) {
        const dx = this.catcherX - item.x;
        const dy = catcherY - item.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 280 && item.y > 40 && item.y < catcherY + 12) {
          const pullStrength = (1 - dist / 280) * 340 + 110;
          item.x += Math.sign(dx) * Math.min(Math.abs(dx), pullStrength * dt);
        }
      }

      // Occasional ambient ember spark behind falling meteor
      if (item.kind === 'meteor' && !this.reducedMotion && Math.random() < dt * 14) {
        this.particles.push({
          x: item.x + randomBetween(-item.radius * 0.45, item.radius * 0.45),
          y: item.y - item.radius * 0.5,
          vx: randomBetween(-18, 18),
          vy: randomBetween(-48, -18),
          size: randomBetween(1.6, 3.2),
          alpha: 0.75,
          life: 0,
          maxLife: randomBetween(0.22, 0.4),
          color: Math.random() < 0.5 ? '#f87171' : '#fb923c',
          shape: 'dot',
        });
      }

      const horizontalPad = item.kind === 'meteor' ? -4 : 8;
      const hitHalfW = Math.max(14, halfW + horizontalPad);
      const catchTop = catcherY - halfH - item.radius * 0.8;
      const catchBottom = catcherY + halfH + item.radius * 0.35;

      const caught =
        item.y >= catchTop &&
        item.y <= catchBottom &&
        Math.abs(item.x - this.catcherX) <= hitHalfW + item.radius * 0.45;

      if (caught) {
        this.handleCatch(item, catcherY);
        if (this.phase !== 'playing') {
          remaining.push(...this.items.slice(i + 1));
          break;
        }
        continue;
      }

      if (item.y - item.radius > this.height) {
        // Missing meteors, power-ups, and extra lives is harmless
        if (item.kind === 'star' || item.kind === 'bonus') {
          this.handleMiss(item);
          if (this.phase !== 'playing') {
            remaining.push(...this.items.slice(i + 1));
            break;
          }
        }
        continue;
      }

      remaining.push(item);
    }

    this.items = remaining;
  }

  private handleCatch(item: FallingItem, catcherY: number): void {
    const config = DIFFICULTY_CONFIGS[this.difficulty];

    if (item.kind === 'meteor') {
      if (this.activePowerUps.shield > 0) {
        this.activePowerUps.shield = 0;
        this.catcherBounce = 0.7;
        this.catcherGlow = 0.9;
        this.catcherGlowColor = '56, 189, 248';
        this.spawnRing(item.x, catcherY - 6, 68, '#38bdf8');
        this.spawnBurst(item.x, catcherY - 8, 14, '#7dd3fc', 'diamond');
        this.spawnPop(item.x, catcherY - 30, 'Blocked!', '#bae6fd');
        this.callbacks.onShieldBlock?.();
        this.emitHud();
        return;
      }

      this.streak = 0;
      this.lives = Math.max(0, this.lives - 1);
      this.hurtFlash = 0.88;
      this.screenShake = this.reducedMotion ? 0 : 1.0;
      this.catcherBounce = 0.8;
      this.spawnRing(item.x, catcherY - 4, 52, '#ef4444');
      this.spawnBurst(item.x, catcherY - 4, 14, '#f87171', 'dot');
      this.spawnPop(item.x, catcherY - 28, '-1 life', '#fca5a5');
      this.callbacks.onMeteorHit?.();
      this.checkEndCondition();
      this.emitHud();
      return;
    }

    if (item.kind === 'heart') {
      this.catcherBounce = 0.85;
      this.catcherGlow = 1;
      this.catcherGlowColor = '251, 113, 133';
      this.spawnRing(item.x, catcherY - 6, 56, '#fb7185');
      this.spawnBurst(item.x, catcherY - 8, 12, '#fda4af', 'diamond');
      if (this.lives < config.maxLives) {
        this.lives += 1;
        this.spawnPop(item.x, catcherY - 30, '+1 life', '#fecdd3');
      } else {
        this.score = Math.min(config.targetScore, this.score + GAME_CONFIG.extraLifeFullScore);
        this.spawnPop(item.x, catcherY - 30, `Full! +${GAME_CONFIG.extraLifeFullScore}`, '#fecdd3');
      }
      this.callbacks.onExtraLife?.();
      this.checkEndCondition();
      this.emitHud();
      return;
    }

    if (
      item.kind === 'magnet' ||
      item.kind === 'shield' ||
      item.kind === 'wide' ||
      item.kind === 'slow'
    ) {
      this.activePowerUps[item.kind] = POWERUP_DURATIONS[item.kind];
      this.catcherBounce = 0.85;
      this.catcherGlow = 1;
      const meta: Record<Exclude<PowerUpKind, 'heart'>, { color: string; glow: string; label: string }> = {
        magnet: { color: '#34d399', glow: '52, 211, 153', label: 'Magnet!' },
        shield: { color: '#38bdf8', glow: '56, 189, 248', label: 'Shield!' },
        wide: { color: '#c084fc', glow: '192, 132, 252', label: 'Wide!' },
        slow: { color: '#fbbf24', glow: '251, 191, 36', label: 'Slow Mo!' },
      };
      const info = meta[item.kind];
      this.catcherGlowColor = info.glow;
      this.spawnRing(item.x, catcherY - 6, 60, info.color);
      this.spawnBurst(item.x, catcherY - 8, 14, info.color, 'diamond');
      this.spawnPop(item.x, catcherY - 30, info.label, info.color);
      this.callbacks.onPowerUp?.(item.kind);
      this.emitHud();
      return;
    }

    // Normal or Bonus Star
    this.streak += 1;
    const points =
      item.kind === 'bonus' ? GAME_CONFIG.bonusStarPoints : GAME_CONFIG.normalStarPoints;
    this.score = Math.min(config.targetScore, this.score + points);
    this.catcherBounce = item.kind === 'bonus' ? 0.92 : 0.58;
    this.catcherGlow = item.kind === 'bonus' ? 1.0 : 0.7;

    if (item.kind === 'bonus') {
      this.catcherGlowColor = '34, 211, 238';
      this.bonusFlash = 0.42;
      this.spawnRing(item.x, catcherY - 6, 60, '#22d3ee');
      this.spawnBurst(item.x, catcherY - 8, 16, '#67e8f9', 'diamond');
      this.spawnPop(item.x, catcherY - 28, `+${points}`, '#a5f3fc');
      this.callbacks.onBonusCatch?.();
    } else {
      this.catcherGlowColor = '254, 240, 138';
      this.spawnRing(item.x, catcherY - 6, 42, '#fbbf24');
      this.spawnBurst(item.x, catcherY - 8, 9, '#fde68a', 'dot');
      const label = this.streak >= 5 ? `+${points} (${this.streak}x)` : `+${points}`;
      this.spawnPop(item.x, catcherY - 26, label, '#fef08a');
      this.callbacks.onStarCatch?.(this.streak);
    }

    this.checkEndCondition();
    this.emitHud();
  }

  private handleMiss(item: FallingItem): void {
    this.streak = 0;
    this.lives = Math.max(0, this.lives - 1);
    this.hurtFlash = 0.72;
    this.screenShake = this.reducedMotion ? 0 : 0.45;
    const popX = clamp(item.x, 48, this.width - 48);
    this.spawnRing(popX, this.height - 10, 44, '#f87171');
    this.spawnBurst(popX, this.height - 8, 8, '#fca5a5', 'dot');
    this.spawnPop(popX, this.height - 34, 'Missed', '#fca5a5');
    this.callbacks.onStarMiss?.();
    this.checkEndCondition();
    this.emitHud();
  }

  private checkEndCondition(): void {
    const config = DIFFICULTY_CONFIGS[this.difficulty];
    if (this.lives <= 0) {
      this.phase = 'lose';
      this.clearInputs();
      this.callbacks.onLose?.(this.score, this.difficulty);
    } else if (this.score >= config.targetScore) {
      this.phase = 'win';
      this.clearInputs();
      this.spawnRing(this.catcherX, this.getCatcherY() - 10, 140, '#fde68a');
      this.spawnBurst(this.catcherX, this.getCatcherY() - 20, 28, '#fef08a', 'diamond');
      this.spawnBurst(this.width * 0.5, this.height * 0.36, 22, '#67e8f9', 'diamond');
      this.callbacks.onWin?.(this.score, this.difficulty);
    }
  }

  private spawnRing(x: number, y: number, maxRadius: number, color: string): void {
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius,
      alpha: 0.92,
      color,
    });
  }

  private spawnBurst(
    x: number,
    y: number,
    count: number,
    color: string,
    shape: 'dot' | 'diamond'
  ): void {
    if (this.reducedMotion) return;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + randomBetween(-0.28, 0.28);
      const speed = randomBetween(55, 190);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - randomBetween(20, 75),
        size: randomBetween(2.2, 4.6),
        alpha: 1,
        life: 0,
        maxLife: randomBetween(0.35, 0.72),
        color,
        shape,
      });
    }
  }

  private spawnPop(x: number, y: number, text: string, color: string): void {
    this.pops.push({
      x: clamp(x, 54, this.width - 54),
      y,
      vy: -58,
      text,
      alpha: 1,
      life: 0,
      maxLife: 0.76,
      color,
    });
  }

  private updateShootingStars(dt: number): void {
    if (!this.reducedMotion) {
      this.shootingStarTimer -= dt;
      if (this.shootingStarTimer <= 0 && this.shootingStars.length < 2) {
        const startX = randomBetween(this.width * 0.1, this.width * 0.75);
        const startY = randomBetween(this.height * 0.04, this.height * 0.28);
        const angle = randomBetween(0.38, 0.62);
        const speed = randomBetween(420, 620);
        this.shootingStars.push({
          x: startX,
          y: startY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          length: randomBetween(55, 105),
          life: 0,
          maxLife: randomBetween(0.65, 1.05),
        });
        this.shootingStarTimer = randomBetween(4.2, 9.5);
      }
    }

    const next: ShootingStar[] = [];
    for (const s of this.shootingStars) {
      s.life += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.life < s.maxLife) {
        next.push(s);
      }
    }
    this.shootingStars = next;
  }

  private updateRings(dt: number): void {
    const next: FeedbackRing[] = [];
    for (const ring of this.rings) {
      ring.radius += (ring.maxRadius - ring.radius) * Math.min(1, dt * 10);
      ring.alpha -= dt * 2.4;
      if (ring.alpha > 0.02) {
        next.push(ring);
      }
    }
    this.rings = next;
  }

  private updateParticles(dt: number): void {
    const next: SparkleParticle[] = [];
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 170 * dt; // subtle gravity arc
      p.vx *= 1 - Math.min(1, dt * 1.4);
      p.alpha = Math.max(0, 1 - p.life / p.maxLife);
      if (p.life < p.maxLife) {
        next.push(p);
      }
    }
    this.particles = next;
  }

  private updatePops(dt: number): void {
    const next: FloatingPop[] = [];
    for (const pop of this.pops) {
      pop.life += dt;
      pop.y += pop.vy * dt;
      pop.vy *= 1 - Math.min(1, dt * 2.5);
      pop.alpha = Math.max(0, 1 - pop.life / pop.maxLife);
      if (pop.life < pop.maxLife) {
        next.push(pop);
      }
    }
    this.pops = next;
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    ctx.save();
    if (this.screenShake > 0.01 && !this.reducedMotion) {
      const mag = this.screenShake * 6;
      ctx.translate(randomBetween(-mag, mag), randomBetween(-mag, mag));
    }

    this.drawSkyBackdrop(ctx);
    this.drawShootingStars(ctx);
    if (this.activePowerUps.magnet > 0 && this.phase === 'playing') {
      this.drawMagnetLinks(ctx);
    }
    this.drawFallingItems(ctx);
    this.drawCatcher(ctx);
    this.drawParticles(ctx);
    this.drawRings(ctx);
    this.drawPops(ctx);
    ctx.restore();

    this.drawScreenFlashes(ctx);
  }

  private drawSkyBackdrop(ctx: CanvasRenderingContext2D): void {
    // Rich velvet night-sky vertical gradient
    const sky = ctx.createLinearGradient(0, 0, 0, this.height);
    sky.addColorStop(0, '#050b18');
    sky.addColorStop(0.5, '#0b1830');
    sky.addColorStop(0.86, '#13274a');
    sky.addColorStop(1, '#183158');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle drifting aurora/nebula glow for richer atmosphere without distraction
    const drift = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.25) * 32;
    const nebula1 = ctx.createRadialGradient(
      this.width * 0.28 + drift,
      this.height * 0.34,
      20,
      this.width * 0.28 + drift,
      this.height * 0.34,
      Math.max(this.width, this.height) * 0.42
    );
    nebula1.addColorStop(0, 'rgba(56, 189, 248, 0.075)');
    nebula1.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = nebula1;
    ctx.fillRect(0, 0, this.width, this.height);

    const nebula2 = ctx.createRadialGradient(
      this.width * 0.74 - drift * 0.8,
      this.height * 0.44,
      20,
      this.width * 0.74 - drift * 0.8,
      this.height * 0.44,
      Math.max(this.width, this.height) * 0.38
    );
    nebula2.addColorStop(0, 'rgba(139, 92, 246, 0.065)');
    nebula2.addColorStop(1, 'rgba(139, 92, 246, 0)');
    ctx.fillStyle = nebula2;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle atmospheric horizon band grounding the catcher lane
    const catcherY = this.getCatcherY();
    const horizon = ctx.createLinearGradient(0, catcherY - 52, 0, this.height);
    horizon.addColorStop(0, 'rgba(251, 191, 36, 0)');
    horizon.addColorStop(0.75, 'rgba(56, 189, 248, 0.07)');
    horizon.addColorStop(1, 'rgba(15, 23, 42, 0.42)');
    ctx.fillStyle = horizon;
    ctx.fillRect(0, catcherY - 52, this.width, this.height - (catcherY - 52));

    // Distant quiet crescent moon tucked away from HUD corners
    const moonX = this.width > 760 ? this.width * 0.14 : this.width * 0.18;
    const moonY = clamp(this.height * 0.21, 96, 185);
    const moonR = clamp(Math.min(this.width, this.height) * 0.048, 22, 36);

    const moonHalo = ctx.createRadialGradient(moonX, moonY, moonR * 0.35, moonX, moonY, moonR * 3.4);
    moonHalo.addColorStop(0, 'rgba(254, 243, 199, 0.16)');
    moonHalo.addColorStop(0.45, 'rgba(254, 243, 199, 0.05)');
    moonHalo.addColorStop(1, 'rgba(254, 243, 199, 0)');
    ctx.fillStyle = moonHalo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 3.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.fillStyle = 'rgba(254, 249, 195, 0.88)';
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#081225';
    ctx.beginPath();
    ctx.arc(moonX + moonR * 0.36, moonY - moonR * 0.22, moonR * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Multi-tint twinkling starfield
    for (const star of this.bgStars) {
      const twinkle = this.reducedMotion
        ? 1
        : 0.58 + 0.42 * Math.sin(this.elapsed * star.twinkleSpeed + star.twinkleOffset);
      ctx.fillStyle = `rgba(${star.tint}, ${(star.alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.nx * this.width, star.ny * this.height, star.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle faint guide track along catcher lane
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const bounds = this.getSpawnBounds();
    const trackStart = Math.max(18, bounds.minX - 24);
    const trackEnd = Math.min(this.width - 18, bounds.maxX + 24);
    ctx.moveTo(trackStart, catcherY + this.catcherHeight * 0.56);
    ctx.lineTo(trackEnd, catcherY + this.catcherHeight * 0.56);
    ctx.stroke();
  }

  private drawShootingStars(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shootingStars) {
      const progress = s.life / s.maxLife;
      const alpha = Math.sin(progress * Math.PI) * 0.65;
      const norm = Math.hypot(s.vx, s.vy) || 1;
      const tailX = s.x - (s.vx / norm) * s.length;
      const tailY = s.y - (s.vy / norm) * s.length;

      const grad = ctx.createLinearGradient(tailX, tailY, s.x, s.y);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(1, `rgba(254, 249, 195, ${alpha.toFixed(3)})`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
  }

  private drawMagnetLinks(ctx: CanvasRenderingContext2D): void {
    const catcherY = this.getCatcherY();
    ctx.save();
    for (const item of this.items) {
      if (item.kind !== 'star' && item.kind !== 'bonus') continue;
      const dist = Math.hypot(this.catcherX - item.x, catcherY - item.y);
      if (dist >= 280 || item.y <= 40 || item.y >= catcherY + 12) continue;
      const strength = (1 - dist / 280) * 0.38;
      ctx.strokeStyle = `rgba(52, 211, 153, ${strength.toFixed(3)})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(this.catcherX, catcherY - 12);
      ctx.lineTo(item.x, item.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawFallingItems(ctx: CanvasRenderingContext2D): void {
    for (const item of this.items) {
      switch (item.kind) {
        case 'star':
          this.drawNormalStar(ctx, item);
          break;
        case 'bonus':
          this.drawBonusStar(ctx, item);
          break;
        case 'meteor':
          this.drawMeteor(ctx, item);
          break;
        case 'heart':
          this.drawHeartItem(ctx, item);
          break;
        case 'magnet':
        case 'shield':
        case 'wide':
        case 'slow':
          this.drawPowerUpOrb(ctx, item, item.kind);
          break;
      }
    }
  }

  private drawNormalStar(ctx: CanvasRenderingContext2D, item: FallingItem): void {
    const r = item.radius;

    // Gentle luminous tail above falling star
    const trail = ctx.createLinearGradient(item.x, item.y - r * 2.5, item.x, item.y);
    trail.addColorStop(0, 'rgba(253, 224, 71, 0)');
    trail.addColorStop(1, 'rgba(253, 224, 71, 0.24)');
    ctx.strokeStyle = trail;
    ctx.lineWidth = r * 0.48;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(item.x, item.y - r * 2.5);
    ctx.lineTo(item.x, item.y);
    ctx.stroke();

    // Soft golden outer glow
    const glow = ctx.createRadialGradient(item.x, item.y, r * 0.12, item.x, item.y, r * 2.1);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.5)');
    glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(item.x, item.y, r * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);

    ctx.beginPath();
    const spikes = 5;
    const innerR = r * 0.46;
    for (let i = 0; i < spikes * 2; i += 1) {
      const dist = i % 2 === 0 ? r : innerR;
      const angle = (i * Math.PI) / spikes - Math.PI / 2;
      const px = Math.cos(angle) * dist;
      const py = Math.sin(angle) * dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(0, -r * 0.2, 0, 0, 0, r);
    grad.addColorStop(0, '#fffbeb');
    grad.addColorStop(0.5, '#fde047');
    grad.addColorStop(1, '#f59e0b');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(254, 249, 195, 0.92)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }

  private drawBonusStar(ctx: CanvasRenderingContext2D, item: FallingItem): void {
    const r = item.radius;

    const trail = ctx.createLinearGradient(item.x, item.y - r * 3.4, item.x, item.y);
    trail.addColorStop(0, 'rgba(103, 232, 249, 0)');
    trail.addColorStop(1, 'rgba(103, 232, 249, 0.36)');
    ctx.strokeStyle = trail;
    ctx.lineWidth = r * 0.58;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(item.x, item.y - r * 3.4);
    ctx.lineTo(item.x, item.y);
    ctx.stroke();

    const glow = ctx.createRadialGradient(item.x, item.y, r * 0.1, item.x, item.y, r * 2.4);
    glow.addColorStop(0, 'rgba(165, 243, 252, 0.68)');
    glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(item.x, item.y, r * 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);

    ctx.beginPath();
    const innerR = r * 0.28;
    for (let i = 0; i < 8; i += 1) {
      const dist = i % 2 === 0 ? r * 1.18 : innerR;
      const angle = (i * Math.PI) / 4;
      const px = Math.cos(angle) * dist;
      const py = Math.sin(angle) * dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.18);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.45, '#a5f3fc');
    grad.addColorStop(1, '#06b6d4');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }

  private drawMeteor(ctx: CanvasRenderingContext2D, item: FallingItem): void {
    const r = item.radius;
    const vertices = item.vertices ?? createMeteorVertices();

    const plume = ctx.createLinearGradient(item.x, item.y - r * 2.9, item.x, item.y);
    plume.addColorStop(0, 'rgba(220, 38, 38, 0)');
    plume.addColorStop(0.6, 'rgba(249, 115, 22, 0.2)');
    plume.addColorStop(1, 'rgba(239, 68, 68, 0.42)');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.moveTo(item.x, item.y - r * 2.9);
    ctx.lineTo(item.x - r * 0.7, item.y - r * 0.08);
    ctx.lineTo(item.x + r * 0.7, item.y - r * 0.08);
    ctx.closePath();
    ctx.fill();

    const aura = ctx.createRadialGradient(item.x, item.y, r * 0.28, item.x, item.y, r * 1.72);
    aura.addColorStop(0, 'rgba(220, 38, 38, 0.34)');
    aura.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(item.x, item.y, r * 1.72, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);

    ctx.beginPath();
    for (let i = 0; i < vertices.length; i += 1) {
      const angle = (i / vertices.length) * Math.PI * 2;
      const dist = r * vertices[i];
      const px = Math.cos(angle) * dist;
      const py = Math.sin(angle) * dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    const body = ctx.createRadialGradient(-r * 0.22, -r * 0.2, 1, 0, 0, r * 1.1);
    body.addColorStop(0, '#7f1d1d');
    body.addColorStop(0.65, '#450a0a');
    body.addColorStop(1, '#1f0707');
    ctx.fillStyle = body;
    ctx.fill();

    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.32, -r * 0.3);
    ctx.lineTo(r * 0.28, r * 0.26);
    ctx.moveTo(r * 0.26, -r * 0.28);
    ctx.lineTo(-r * 0.28, r * 0.24);
    ctx.stroke();

    ctx.restore();
  }

  private drawHeartItem(ctx: CanvasRenderingContext2D, item: FallingItem): void {
    const r = item.radius;
    const pulse = this.reducedMotion ? 1 : 1 + Math.sin(this.elapsed * 6 + item.wobblePhase) * 0.08;

    const glow = ctx.createRadialGradient(item.x, item.y, r * 0.15, item.x, item.y, r * 2.1);
    glow.addColorStop(0, 'rgba(251, 113, 133, 0.52)');
    glow.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(item.x, item.y, r * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.scale(pulse, pulse);

    const s = r * 0.92;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.78);
    ctx.bezierCurveTo(-s * 1.15, s * 0.1, -s * 1.1, -s * 0.85, 0, -s * 0.28);
    ctx.bezierCurveTo(s * 1.1, -s * 0.85, s * 1.15, s * 0.1, 0, s * 0.78);
    ctx.closePath();

    const grad = ctx.createRadialGradient(-s * 0.2, -s * 0.25, 1, 0, 0, s);
    grad.addColorStop(0, '#ffe4e6');
    grad.addColorStop(0.45, '#fb7185');
    grad.addColorStop(1, '#be123c');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = '#fecdd3';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.restore();
  }

  private drawPowerUpOrb(
    ctx: CanvasRenderingContext2D,
    item: FallingItem,
    kind: Exclude<PowerUpKind, 'heart'>
  ): void {
    const r = item.radius;
    const pulse = this.reducedMotion ? 1 : 1 + Math.sin(this.elapsed * 5 + item.wobblePhase) * 0.06;

    const palette: Record<
      Exclude<PowerUpKind, 'heart'>,
      { bg: string; border: string; glow: string; glyph: string }
    > = {
      magnet: { bg: 'rgba(6, 78, 59, 0.92)', border: '#34d399', glow: '52, 211, 153', glyph: '#ecfdf5' },
      shield: { bg: 'rgba(12, 74, 110, 0.92)', border: '#38bdf8', glow: '56, 189, 248', glyph: '#f0f9ff' },
      wide: { bg: 'rgba(76, 29, 149, 0.92)', border: '#c084fc', glow: '192, 132, 252', glyph: '#faf5ff' },
      slow: { bg: 'rgba(120, 53, 15, 0.92)', border: '#fbbf24', glow: '251, 191, 36', glyph: '#fffbeb' },
    };
    const p = palette[kind];

    const aura = ctx.createRadialGradient(item.x, item.y, r * 0.25, item.x, item.y, r * 2.1);
    aura.addColorStop(0, `rgba(${p.glow}, 0.5)`);
    aura.addColorStop(1, `rgba(${p.glow}, 0)`);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(item.x, item.y, r * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.scale(pulse, pulse);

    ctx.fillStyle = p.bg;
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = p.glyph;
    ctx.fillStyle = p.glyph;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const s = r * 0.48;
    if (kind === 'magnet') {
      // Horseshoe U-shape
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, -s * 0.65);
      ctx.lineTo(-s * 0.85, s * 0.15);
      ctx.arc(0, s * 0.15, s * 0.85, Math.PI, 0, true);
      ctx.lineTo(s * 0.85, -s * 0.65);
      ctx.stroke();
      ctx.fillRect(-s * 1.0, -s * 0.85, s * 0.34, s * 0.35);
      ctx.fillRect(s * 0.66, -s * 0.85, s * 0.34, s * 0.35);
    } else if (kind === 'shield') {
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.05);
      ctx.lineTo(s * 0.9, -s * 0.6);
      ctx.lineTo(s * 0.72, s * 0.35);
      ctx.quadraticCurveTo(0, s * 1.05, 0, s * 1.05);
      ctx.quadraticCurveTo(0, s * 1.05, -s * 0.72, s * 0.35);
      ctx.lineTo(-s * 0.9, -s * 0.6);
      ctx.closePath();
      ctx.stroke();
    } else if (kind === 'wide') {
      // Horizontal double-headed expand arrow
      ctx.beginPath();
      ctx.moveTo(-s * 1.05, 0);
      ctx.lineTo(s * 1.05, 0);
      ctx.moveTo(-s * 0.55, -s * 0.5);
      ctx.lineTo(-s * 1.05, 0);
      ctx.lineTo(-s * 0.55, s * 0.5);
      ctx.moveTo(s * 0.55, -s * 0.5);
      ctx.lineTo(s * 1.05, 0);
      ctx.lineTo(s * 0.55, s * 0.5);
      ctx.stroke();
    } else if (kind === 'slow') {
      // Hourglass silhouette
      ctx.beginPath();
      ctx.moveTo(-s * 0.75, -s * 0.85);
      ctx.lineTo(s * 0.75, -s * 0.85);
      ctx.lineTo(-s * 0.75, s * 0.85);
      ctx.lineTo(s * 0.75, s * 0.85);
      ctx.closePath();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawCatcher(ctx: CanvasRenderingContext2D): void {
    const x = this.catcherX;
    const y = this.getCatcherY();
    const halfW = this.getCatcherHalfWidth();
    const h = this.catcherHeight;

    const tilt = this.reducedMotion ? 0 : clamp(this.catcherVx / 1600, -0.14, 0.14);
    const bounceY = this.reducedMotion ? 0 : Math.sin(this.catcherBounce * Math.PI) * 5;
    const stretchX = this.reducedMotion ? 1 : 1 + this.catcherBounce * 0.08;
    const squashY = this.reducedMotion ? 1 : 1 - this.catcherBounce * 0.08;

    // Grounded soft shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    ctx.beginPath();
    ctx.ellipse(x, y + h * 0.62, halfW * 0.88, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Magnet emerald arc field indicator on catcher
    if (this.activePowerUps.magnet > 0) {
      const wave = this.reducedMotion ? 0.5 : (this.elapsed * 2.2) % 1;
      ctx.save();
      ctx.strokeStyle = `rgba(52, 211, 153, ${(0.45 * (1 - wave)).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y - 4, halfW * 0.7 + wave * 34, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.restore();
    }

    // Active bloom inside bowl on recent catch / power-up
    if (this.catcherGlow > 0.01) {
      const bloom = ctx.createRadialGradient(x, y - 2, 4, x, y - 2, halfW * 1.2);
      bloom.addColorStop(0, `rgba(${this.catcherGlowColor}, ${(0.58 * this.catcherGlow).toFixed(3)})`);
      bloom.addColorStop(1, `rgba(${this.catcherGlowColor}, 0)`);
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(x, y - 2, halfW * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(x, y + bounceY);
    ctx.rotate(tilt);
    ctx.scale(stretchX, squashY);

    // Curved crescent bowl body
    ctx.beginPath();
    ctx.moveTo(-halfW, -h * 0.45);
    ctx.quadraticCurveTo(0, h * 0.15, halfW, -h * 0.45);
    ctx.quadraticCurveTo(halfW * 0.82, h * 0.65, 0, h * 0.68);
    ctx.quadraticCurveTo(-halfW * 0.82, h * 0.65, -halfW, -h * 0.45);
    ctx.closePath();

    const bowlGrad = ctx.createLinearGradient(0, -h * 0.45, 0, h * 0.7);
    if (this.activePowerUps.wide > 0) {
      bowlGrad.addColorStop(0, '#f3e8ff');
      bowlGrad.addColorStop(0.28, '#c084fc');
      bowlGrad.addColorStop(0.75, '#7e22ce');
      bowlGrad.addColorStop(1, '#581c87');
    } else {
      bowlGrad.addColorStop(0, '#fef3c7');
      bowlGrad.addColorStop(0.28, '#f59e0b');
      bowlGrad.addColorStop(0.75, '#b45309');
      bowlGrad.addColorStop(1, '#78350f');
    }
    ctx.fillStyle = bowlGrad;
    ctx.fill();

    // High-contrast top rim
    ctx.strokeStyle = this.activePowerUps.wide > 0 ? '#faf5ff' : '#fffbeb';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-halfW + 1, -h * 0.44);
    ctx.quadraticCurveTo(0, h * 0.14, halfW - 1, -h * 0.44);
    ctx.stroke();

    // Decorative inner crescent accent
    ctx.strokeStyle = 'rgba(254, 243, 199, 0.42)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-halfW * 0.52, h * 0.24);
    ctx.quadraticCurveTo(0, h * 0.46, halfW * 0.52, h * 0.24);
    ctx.stroke();

    ctx.restore();

    // Protective translucent sky-blue shield dome when Shield is active
    if (this.activePowerUps.shield > 0) {
      const pulse = this.reducedMotion ? 1 : 0.92 + Math.sin(this.elapsed * 6) * 0.08;
      ctx.save();
      ctx.strokeStyle = `rgba(125, 211, 252, ${(0.82 * pulse).toFixed(3)})`;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.13)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(x, y - 2, halfW + 12, h * 1.45, 0, Math.PI, 0, false);
      ctx.quadraticCurveTo(x + halfW + 12, y + h * 0.85, x, y + h * 0.92);
      ctx.quadraticCurveTo(x - halfW - 12, y + h * 0.85, x - halfW - 12, y - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(p.alpha, 0, 1);
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      if (p.shape === 'diamond') {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-p.size * 0.65, -p.size * 0.65, p.size * 1.3, p.size * 1.3);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawRings(ctx: CanvasRenderingContext2D): void {
    for (const ring of this.rings) {
      ctx.save();
      ctx.globalAlpha = clamp(ring.alpha, 0, 1);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawPops(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.font = '700 17px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const pop of this.pops) {
      ctx.globalAlpha = clamp(pop.alpha, 0, 1);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
      ctx.fillText(pop.text, pop.x, pop.y + 1.5);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  private drawScreenFlashes(ctx: CanvasRenderingContext2D): void {
    if (this.activePowerUps.slow > 0 && this.phase === 'playing') {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.045)';
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (this.hurtFlash > 0.01) {
      const grad = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        Math.min(this.width, this.height) * 0.22,
        this.width * 0.5,
        this.height * 0.5,
        Math.max(this.width, this.height) * 0.72
      );
      grad.addColorStop(0, 'rgba(220, 38, 38, 0)');
      grad.addColorStop(1, `rgba(220, 38, 38, ${(0.36 * this.hurtFlash).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (this.bonusFlash > 0.01) {
      ctx.fillStyle = `rgba(103, 232, 249, ${(0.09 * this.bonusFlash).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }
}
