import {
  BgStar,
  FallingItem,
  FeedbackRing,
  FloatingPop,
  GAME_CONFIG,
  GamePhase,
  HudSnapshot,
  ItemKind,
} from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function createMeteorVertices(points = 9): number[] {
  const vertices: number[] = [];
  for (let i = 0; i < points; i += 1) {
    // Alternating slight dents creates an unmistakably rocky silhouette
    const base = i % 2 === 0 ? 1.06 : 0.78;
    vertices.push(base + randomBetween(-0.1, 0.1));
  }
  return vertices;
}

function createBackgroundStars(count = 68): BgStar[] {
  const stars: BgStar[] = [];
  for (let i = 0; i < count; i += 1) {
    stars.push({
      nx: Math.random(),
      ny: Math.random() * 0.9,
      size: Math.random() < 0.14 ? randomBetween(1.8, 2.5) : randomBetween(0.7, 1.6),
      alpha: randomBetween(0.22, 0.85),
      twinkleSpeed: randomBetween(0.9, 2.6),
      twinkleOffset: randomBetween(0, Math.PI * 2),
    });
  }
  return stars;
}

export class StarCatcherEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudChange: (snapshot: HudSnapshot) => void;
  private reducedMotion: boolean;

  private width = 800;
  private height = 600;
  private dpr = 1;

  private phase: GamePhase = 'title';
  private score = 0;
  private lives: number = GAME_CONFIG.startingLives;

  private catcherX = 400;
  private catcherVx = 0;
  private catcherWidth = 96;
  private catcherHeight = 24;
  private catcherBounce = 0;
  private catcherGlow = 0;

  private leftHeld = false;
  private rightHeld = false;
  private pointerTargetX: number | null = null;

  private items: FallingItem[] = [];
  private rings: FeedbackRing[] = [];
  private pops: FloatingPop[] = [];
  private bgStars: BgStar[];

  private nextItemId = 1;
  private spawnTimer = 0.55;
  private lastStarX: number | null = null;
  private elapsed = 0;
  private hurtFlash = 0;
  private bonusFlash = 0;

  constructor(
    canvas: HTMLCanvasElement,
    onHudChange: (snapshot: HudSnapshot) => void,
    reducedMotion: boolean
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context.');
    }
    this.ctx = context;
    this.onHudChange = onHudChange;
    this.reducedMotion = reducedMotion;
    this.bgStars = createBackgroundStars();

    this.resize(window.innerWidth, window.innerHeight);
    this.emitHud();
  }

  public setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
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

    // Proportion catcher fairly across narrow mobile and wide desktop screens
    this.catcherWidth = clamp(safeWidth * 0.14, 78, 114);
    this.catcherHeight = clamp(this.catcherWidth * 0.24, 20, 27);

    // Preserve relative catcher position across window resizes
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

  public startGame(): void {
    this.phase = 'playing';
    this.score = 0;
    this.lives = GAME_CONFIG.startingLives;
    this.items = [];
    this.rings = [];
    this.pops = [];
    this.spawnTimer = 0.45;
    this.lastStarX = this.width / 2;
    this.hurtFlash = 0;
    this.bonusFlash = 0;
    this.catcherBounce = 0;
    this.catcherGlow = 0;
    this.catcherVx = 0;
    this.catcherX = this.width / 2;
    this.pointerTargetX = null;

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

    // Fade feedback effects across all states so win/lose screens settle cleanly
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.8);
    this.bonusFlash = Math.max(0, this.bonusFlash - dt * 2.6);
    this.catcherBounce = Math.max(0, this.catcherBounce - dt * 5.2);
    this.catcherGlow = Math.max(0, this.catcherGlow - dt * 3.4);

    this.updateRings(dt);
    this.updatePops(dt);

    if (this.phase === 'playing') {
      this.updateCatcher(dt);
      this.updateSpawner(dt);
      this.updateItems(dt);
    }

    this.render();
  }

  private emitHud(): void {
    this.onHudChange({
      phase: this.phase,
      score: this.score,
      lives: this.lives,
    });
  }

  private getCatcherY(): number {
    const bottomPadding = clamp(this.height * 0.085, 38, 66);
    return this.height - bottomPadding;
  }

  private getCatcherHalfWidth(): number {
    return this.catcherWidth * 0.5;
  }

  private clampCatcherX(x: number): number {
    const margin = this.getCatcherHalfWidth() + 12;
    return clamp(x, margin, this.width - margin);
  }

  private getSpawnBounds(): { minX: number; maxX: number; span: number } {
    const margin = Math.max(GAME_CONFIG.spawnMarginMin, this.getCatcherHalfWidth() * 0.85);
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
    return clamp(this.score / GAME_CONFIG.targetScore, 0, 1);
  }

  private updateCatcher(dt: number): void {
    const prevX = this.catcherX;
    const dir = (this.rightHeld ? 1 : 0) - (this.leftHeld ? 1 : 0);

    if (dir !== 0) {
      const { span } = this.getSpawnBounds();
      const speed = clamp(span * 0.92, 430, 690);
      this.catcherX = this.clampCatcherX(this.catcherX + dir * speed * dt);
    } else if (this.pointerTargetX !== null) {
      // Responsive direct drag tracking with micro-smoothing
      const followRate = 1 - Math.exp(-26 * dt);
      const nextX = this.catcherX + (this.pointerTargetX - this.catcherX) * followRate;
      this.catcherX = this.clampCatcherX(nextX);
    }

    const instantVx = dt > 0 ? (this.catcherX - prevX) / dt : 0;
    this.catcherVx += (instantVx - this.catcherVx) * (1 - Math.exp(-16 * dt));
  }

  private updateSpawner(dt: number): void {
    const t = this.getDifficultyProgress();
    const maxActiveItems = this.score < 8 ? 3 : this.score < 20 ? 4 : 5;

    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) {
      return;
    }

    if (this.items.length < maxActiveItems) {
      this.spawnItem(t);
    }

    // Gentle spawn cadence ramp within the single session (no separate levels)
    const minInterval = 1.05 - t * 0.42;
    const maxInterval = 1.38 - t * 0.5;
    this.spawnTimer = randomBetween(minInterval, maxInterval);
  }

  private pickItemKind(t: number): ItemKind {
    // Keep the opening few seconds inviting before introducing meteors
    if (this.score < 2 && this.items.every((item) => item.kind !== 'meteor')) {
      return Math.random() < 0.16 ? 'bonus' : 'star';
    }

    const meteorChance = 0.17 + t * 0.13;
    const bonusChance = 0.15;
    const roll = Math.random();

    if (roll < meteorChance) {
      // Cap simultaneous meteors so the sky never feels unfair
      const activeMeteors = this.items.filter((item) => item.kind === 'meteor').length;
      if (activeMeteors < 2) {
        return 'meteor';
      }
      return 'star';
    }
    if (roll < meteorChance + bonusChance) {
      return 'bonus';
    }
    return 'star';
  }

  private spawnItem(t: number): void {
    const kind = this.pickItemKind(t);
    const bounds = this.getSpawnBounds();
    const catcherY = this.getCatcherY();

    // Express fall speed as duration across screen so mobile and desktop feel identical
    const baseDuration = 3.05 - t * 1.15;
    const kindSpeedMultiplier = kind === 'bonus' ? 1.18 : kind === 'meteor' ? 1.08 : 1.0;
    const travelHeight = Math.max(260, catcherY + 40);
    const vy = (travelHeight / baseDuration) * kindSpeedMultiplier * randomBetween(0.94, 1.08);

    const radius =
      kind === 'star'
        ? clamp(this.width * 0.024, 14, 18)
        : kind === 'bonus'
          ? clamp(this.width * 0.019, 11, 15)
          : clamp(this.width * 0.025, 15, 19);

    let spawnX = randomBetween(bounds.minX, bounds.maxX);
    const minSpacing = Math.max(66, this.catcherWidth * 0.72);
    const maxStarJump = bounds.span * 0.68;

    // Try several candidates to avoid overlapping spawns or unfair cross-screen jumps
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

    if (kind !== 'meteor') {
      this.lastStarX = spawnX;
    }

    this.items.push({
      id: this.nextItemId++,
      kind,
      x: spawnX,
      y: -radius - 10,
      radius,
      vy,
      rotation: randomBetween(0, Math.PI * 2),
      rotationSpeed:
        kind === 'star'
          ? randomBetween(-1.2, 1.2)
          : kind === 'bonus'
            ? randomBetween(2.2, 3.4) * (Math.random() < 0.5 ? 1 : -1)
            : randomBetween(-2.0, 2.0),
      wobblePhase: randomBetween(0, Math.PI * 2),
      vertices: kind === 'meteor' ? createMeteorVertices() : undefined,
    });
  }

  private updateItems(dt: number): void {
    const catcherY = this.getCatcherY();
    const halfW = this.getCatcherHalfWidth();
    const halfH = this.catcherHeight * 0.5;
    const remaining: FallingItem[] = [];

    for (const item of this.items) {
      item.y += item.vy * dt;
      item.rotation += item.rotationSpeed * dt;

      // Subtle side shimmer for bonus stars makes them feel lively without hurting predictability
      if (item.kind === 'bonus' && !this.reducedMotion) {
        item.x += Math.sin(this.elapsed * 4.5 + item.wobblePhase) * 14 * dt;
        const bounds = this.getSpawnBounds();
        item.x = clamp(item.x, bounds.minX, bounds.maxX);
      }

      // Forgiving hitbox: slightly generous for stars, slightly tighter for meteors
      const horizontalPad = item.kind === 'meteor' ? -4 : 7;
      const hitHalfW = Math.max(12, halfW + horizontalPad);
      const catchTop = catcherY - halfH - item.radius * 0.75;
      const catchBottom = catcherY + halfH + item.radius * 0.35;

      const caught =
        item.y >= catchTop &&
        item.y <= catchBottom &&
        Math.abs(item.x - this.catcherX) <= hitHalfW + item.radius * 0.45;

      if (caught) {
        this.handleCatch(item, catcherY);
        if (this.phase !== 'playing') {
          remaining.push(...this.items.slice(this.items.indexOf(item) + 1));
          break;
        }
        continue;
      }

      // Off the bottom of the screen
      if (item.y - item.radius > this.height) {
        if (item.kind !== 'meteor') {
          this.handleMiss(item);
          if (this.phase !== 'playing') {
            remaining.push(...this.items.slice(this.items.indexOf(item) + 1));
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
    if (item.kind === 'meteor') {
      this.lives = Math.max(0, this.lives - 1);
      this.hurtFlash = 0.85;
      this.catcherBounce = 0.75;
      this.spawnRing(item.x, catcherY - 4, 48, '#ef4444');
      this.spawnPop(item.x, catcherY - 26, '-1 life', '#fca5a5');
      this.checkEndCondition();
      this.emitHud();
      return;
    }

    const points =
      item.kind === 'bonus' ? GAME_CONFIG.bonusStarPoints : GAME_CONFIG.normalStarPoints;
    this.score = Math.min(GAME_CONFIG.targetScore, this.score + points);
    this.catcherBounce = item.kind === 'bonus' ? 0.9 : 0.55;
    this.catcherGlow = item.kind === 'bonus' ? 1.0 : 0.65;

    if (item.kind === 'bonus') {
      this.bonusFlash = 0.4;
      this.spawnRing(item.x, catcherY - 6, 56, '#22d3ee');
      this.spawnPop(item.x, catcherY - 28, `+${points}`, '#a5f3fc');
    } else {
      this.spawnRing(item.x, catcherY - 6, 40, '#fbbf24');
      this.spawnPop(item.x, catcherY - 26, `+${points}`, '#fef08a');
    }

    this.checkEndCondition();
    this.emitHud();
  }

  private handleMiss(item: FallingItem): void {
    this.lives = Math.max(0, this.lives - 1);
    this.hurtFlash = 0.7;
    const popX = clamp(item.x, 48, this.width - 48);
    this.spawnRing(popX, this.height - 10, 42, '#f87171');
    this.spawnPop(popX, this.height - 34, 'Missed', '#fca5a5');
    this.checkEndCondition();
    this.emitHud();
  }

  private checkEndCondition(): void {
    if (this.lives <= 0) {
      this.phase = 'lose';
      this.clearInputs();
    } else if (this.score >= GAME_CONFIG.targetScore) {
      this.phase = 'win';
      this.clearInputs();
      // Subtle celebratory ring at the catcher
      this.spawnRing(this.catcherX, this.getCatcherY() - 10, 120, '#fde68a');
    }
  }

  private spawnRing(x: number, y: number, maxRadius: number, color: string): void {
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius,
      alpha: 0.9,
      color,
    });
  }

  private spawnPop(x: number, y: number, text: string, color: string): void {
    this.pops.push({
      x: clamp(x, 42, this.width - 42),
      y,
      vy: -56,
      text,
      alpha: 1,
      life: 0,
      maxLife: 0.72,
      color,
    });
  }

  private updateRings(dt: number): void {
    const next: FeedbackRing[] = [];
    for (const ring of this.rings) {
      ring.radius += (ring.maxRadius - ring.radius) * Math.min(1, dt * 11);
      ring.alpha -= dt * 2.7;
      if (ring.alpha > 0.02) {
        next.push(ring);
      }
    }
    this.rings = next;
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

    this.drawSkyBackdrop(ctx);
    this.drawFallingItems(ctx);
    this.drawCatcher(ctx);
    this.drawRings(ctx);
    this.drawPops(ctx);
    this.drawScreenFlashes(ctx);
  }

  private drawSkyBackdrop(ctx: CanvasRenderingContext2D): void {
    // Rich velvet night-sky vertical gradient
    const sky = ctx.createLinearGradient(0, 0, 0, this.height);
    sky.addColorStop(0, '#050b18');
    sky.addColorStop(0.55, '#0b1830');
    sky.addColorStop(0.88, '#13274a');
    sky.addColorStop(1, '#183158');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle atmospheric horizon band so the catcher rail reads effortlessly
    const catcherY = this.getCatcherY();
    const horizon = ctx.createLinearGradient(0, catcherY - 40, 0, this.height);
    horizon.addColorStop(0, 'rgba(251, 191, 36, 0)');
    horizon.addColorStop(0.75, 'rgba(56, 189, 248, 0.06)');
    horizon.addColorStop(1, 'rgba(15, 23, 42, 0.35)');
    ctx.fillStyle = horizon;
    ctx.fillRect(0, catcherY - 40, this.width, this.height - (catcherY - 40));

    // Distant quiet crescent moon tucked away from HUD corners
    const moonX = this.width > 760 ? this.width * 0.16 : this.width * 0.2;
    const moonY = clamp(this.height * 0.21, 96, 180);
    const moonR = clamp(Math.min(this.width, this.height) * 0.048, 22, 36);

    const moonHalo = ctx.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * 3.1);
    moonHalo.addColorStop(0, 'rgba(254, 243, 199, 0.14)');
    moonHalo.addColorStop(1, 'rgba(254, 243, 199, 0)');
    ctx.fillStyle = moonHalo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 3.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.fillStyle = 'rgba(254, 249, 195, 0.85)';
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();
    // Carve crescent shadow matching sky tone
    ctx.fillStyle = '#081225';
    ctx.beginPath();
    ctx.arc(moonX + moonR * 0.36, moonY - moonR * 0.22, moonR * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Twinkling procedural starfield
    for (const star of this.bgStars) {
      const twinkle = this.reducedMotion
        ? 1
        : 0.65 + 0.35 * Math.sin(this.elapsed * star.twinkleSpeed + star.twinkleOffset);
      ctx.fillStyle = `rgba(241, 245, 249, ${(star.alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(star.nx * this.width, star.ny * this.height, star.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle faint guide track along catcher lane for visual grounding
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const bounds = this.getSpawnBounds();
    const trackStart = Math.max(20, bounds.minX - 24);
    const trackEnd = Math.min(this.width - 20, bounds.maxX + 24);
    ctx.moveTo(trackStart, catcherY + this.catcherHeight * 0.56);
    ctx.lineTo(trackEnd, catcherY + this.catcherHeight * 0.56);
    ctx.stroke();
  }

  private drawFallingItems(ctx: CanvasRenderingContext2D): void {
    for (const item of this.items) {
      if (item.kind === 'star') {
        this.drawNormalStar(ctx, item);
      } else if (item.kind === 'bonus') {
        this.drawBonusStar(ctx, item);
      } else {
        this.drawMeteor(ctx, item);
      }
    }
  }

  private drawNormalStar(ctx: CanvasRenderingContext2D, item: FallingItem): void {
    const r = item.radius;
    // Soft golden outer glow
    const glow = ctx.createRadialGradient(item.x, item.y, r * 0.15, item.x, item.y, r * 1.9);
    glow.addColorStop(0, 'rgba(254, 240, 138, 0.45)');
    glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(item.x, item.y, r * 1.9, 0, Math.PI * 2);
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

    ctx.strokeStyle = 'rgba(254, 249, 195, 0.9)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }

  private drawBonusStar(ctx: CanvasRenderingContext2D, item: FallingItem): void {
    const r = item.radius;
    // Brief subtle vertical streak so fast bonus stars read clearly
    const trail = ctx.createLinearGradient(item.x, item.y - r * 3.2, item.x, item.y);
    trail.addColorStop(0, 'rgba(103, 232, 249, 0)');
    trail.addColorStop(1, 'rgba(103, 232, 249, 0.32)');
    ctx.strokeStyle = trail;
    ctx.lineWidth = r * 0.55;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(item.x, item.y - r * 3.0);
    ctx.lineTo(item.x, item.y);
    ctx.stroke();

    // Bright cyan halo
    const glow = ctx.createRadialGradient(item.x, item.y, r * 0.1, item.x, item.y, r * 2.2);
    glow.addColorStop(0, 'rgba(165, 243, 252, 0.6)');
    glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(item.x, item.y, r * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Distinct 4-point diamond/spark silhouette so shape + color identify bonus stars
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);

    ctx.beginPath();
    const innerR = r * 0.3;
    for (let i = 0; i < 8; i += 1) {
      const dist = i % 2 === 0 ? r * 1.15 : innerR;
      const angle = (i * Math.PI) / 4;
      const px = Math.cos(angle) * dist;
      const py = Math.sin(angle) * dist;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.15);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.45, '#a5f3fc');
    grad.addColorStop(1, '#06b6d4');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  private drawMeteor(ctx: CanvasRenderingContext2D, item: FallingItem): void {
    const r = item.radius;
    const vertices = item.vertices ?? createMeteorVertices();

    // Faint crimson ember plume rising above meteor
    const plume = ctx.createLinearGradient(item.x, item.y - r * 2.6, item.x, item.y);
    plume.addColorStop(0, 'rgba(220, 38, 38, 0)');
    plume.addColorStop(1, 'rgba(239, 68, 68, 0.32)');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.moveTo(item.x, item.y - r * 2.6);
    ctx.lineTo(item.x - r * 0.65, item.y - r * 0.1);
    ctx.lineTo(item.x + r * 0.65, item.y - r * 0.1);
    ctx.closePath();
    ctx.fill();

    // Subtle warning rim aura
    const aura = ctx.createRadialGradient(item.x, item.y, r * 0.3, item.x, item.y, r * 1.65);
    aura.addColorStop(0, 'rgba(220, 38, 38, 0.28)');
    aura.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(item.x, item.y, r * 1.65, 0, Math.PI * 2);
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

    // Inner X-like crack/ember line gives crisp non-hue-only hazard read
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

  private drawCatcher(ctx: CanvasRenderingContext2D): void {
    const x = this.catcherX;
    const y = this.getCatcherY();
    const halfW = this.getCatcherHalfWidth();
    const h = this.catcherHeight;

    // Gentle tilt proportional to horizontal velocity for tactile responsiveness
    const tilt = this.reducedMotion ? 0 : clamp(this.catcherVx / 1600, -0.14, 0.14);
    const bounceY = this.reducedMotion ? 0 : Math.sin(this.catcherBounce * Math.PI) * 5;
    const stretchX = this.reducedMotion ? 1 : 1 + this.catcherBounce * 0.08;
    const squashY = this.reducedMotion ? 1 : 1 - this.catcherBounce * 0.08;

    // Soft grounded shadow below catcher
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y + h * 0.62, halfW * 0.85, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm catch bloom inside bowl on recent star catch
    if (this.catcherGlow > 0.01) {
      const bloom = ctx.createRadialGradient(x, y - 2, 4, x, y - 2, halfW * 1.15);
      bloom.addColorStop(0, `rgba(254, 240, 138, ${(0.55 * this.catcherGlow).toFixed(3)})`);
      bloom.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(x, y - 2, halfW * 1.15, 0, Math.PI * 2);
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
    bowlGrad.addColorStop(0, '#fef3c7');
    bowlGrad.addColorStop(0.28, '#f59e0b');
    bowlGrad.addColorStop(0.75, '#b45309');
    bowlGrad.addColorStop(1, '#78350f');
    ctx.fillStyle = bowlGrad;
    ctx.fill();

    // Subtle crisp top rim edge for high-contrast targeting readability
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-halfW + 1, -h * 0.44);
    ctx.quadraticCurveTo(0, h * 0.14, halfW - 1, -h * 0.44);
    ctx.stroke();

    // Decorative crescent inset bar for refined tactile finish
    ctx.strokeStyle = 'rgba(254, 243, 199, 0.4)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-halfW * 0.52, h * 0.24);
    ctx.quadraticCurveTo(0, h * 0.46, halfW * 0.52, h * 0.24);
    ctx.stroke();

    ctx.restore();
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
      ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
      ctx.fillText(pop.text, pop.x, pop.y + 1.5);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.restore();
  }

  private drawScreenFlashes(ctx: CanvasRenderingContext2D): void {
    if (this.hurtFlash > 0.01) {
      const grad = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        Math.min(this.width, this.height) * 0.22,
        this.width * 0.5,
        this.height * 0.5,
        Math.max(this.width, this.height) * 0.7
      );
      grad.addColorStop(0, 'rgba(220, 38, 38, 0)');
      grad.addColorStop(1, `rgba(220, 38, 38, ${(0.34 * this.hurtFlash).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (this.bonusFlash > 0.01) {
      ctx.fillStyle = `rgba(103, 232, 249, ${(0.08 * this.bonusFlash).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }
}
