/**
 * Offline Web Audio synthesizer for Star Catcher background music and SFX.
 * Generates soft ambient night-sky chimes and crisp arcade feedback with zero external audio files.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private muted = false;
  private musicRunning = false;
  private musicTimerId: number | null = null;
  private musicStep = 0;

  // Warm dreamy pentatonic chords (Hz): Fmaj7 -> Dm9 -> Bbmaj7 -> C6
  private readonly melodyNotes = [
    // Bar 1 (Fmaj7)
    349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 587.33, 523.25,
    // Bar 2 (Dm9)
    293.66, 349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 392.0,
    // Bar 3 (Bbmaj7)
    233.08, 293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 293.66,
    // Bar 4 (C6)
    261.63, 329.63, 392.0, 440.0, 523.25, 392.0, 329.63, 392.0,
  ];

  private readonly bassNotes = [174.61, 146.83, 116.54, 130.81];

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, now, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();

        this.masterGain.gain.value = this.muted ? 0 : 1;
        this.musicGain.gain.value = 0.22;
        this.sfxGain.gain.value = 0.65;

        this.musicGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Browser may still block until next gesture
      });
    }
  }

  public startMusic(volumeLevel = 0.22): void {
    this.unlock();
    this.setMusicLevel(volumeLevel);

    if (this.musicRunning) return;
    this.musicRunning = true;

    const tick = () => {
      if (!this.musicRunning) return;
      this.playMusicBeat();
      this.musicTimerId = window.setTimeout(tick, 340);
    };

    tick();
  }

  public setMusicLevel(level: number): void {
    if (!this.musicGain || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(level, now, 0.12);
  }

  public stopMusic(): void {
    this.musicRunning = false;
    if (this.musicTimerId !== null) {
      window.clearTimeout(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  public dispose(): void {
    this.stopMusic();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
    }
  }

  private playMusicBeat(): void {
    if (!this.ctx || !this.musicGain || this.muted || this.ctx.state !== 'running') {
      this.musicStep = (this.musicStep + 1) % this.melodyNotes.length;
      return;
    }

    const now = this.ctx.currentTime;
    const noteFreq = this.melodyNotes[this.musicStep];

    // Gentle bell/harp arpeggio pluck
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(noteFreq, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.24, now + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0008, now + 0.52);

    osc.connect(env);
    env.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.55);

    // Soft warm sub-pad on bar downbeats
    if (this.musicStep % 8 === 0) {
      const barIndex = Math.floor(this.musicStep / 8) % this.bassNotes.length;
      const bassOsc = this.ctx.createOscillator();
      const bassEnv = this.ctx.createGain();
      bassOsc.type = 'triangle';
      bassOsc.frequency.setValueAtTime(this.bassNotes[barIndex], now);

      bassEnv.gain.setValueAtTime(0.0001, now);
      bassEnv.gain.linearRampToValueAtTime(0.2, now + 0.18);
      bassEnv.gain.exponentialRampToValueAtTime(0.001, now + 2.45);

      bassOsc.connect(bassEnv);
      bassEnv.connect(this.musicGain);
      bassOsc.start(now);
      bassOsc.stop(now + 2.5);
    }

    this.musicStep = (this.musicStep + 1) % this.melodyNotes.length;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (!this.ctx || !this.sfxGain || this.muted || this.ctx.state !== 'running') return;

    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + duration);
    }

    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(volume, start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  public playStarCatch(streak = 0): void {
    const semitoneBoost = Math.min(streak, 8);
    const pitchMult = Math.pow(2, semitoneBoost / 24);
    this.playTone(587.33 * pitchMult, 880 * pitchMult, 0.16, 'triangle', 0.24, 0);
    this.playTone(1174.66 * pitchMult, 1174.66 * pitchMult, 0.2, 'sine', 0.12, 0.03);
  }

  public playBonusCatch(): void {
    this.playTone(523.25, 523.25, 0.14, 'triangle', 0.22, 0);
    this.playTone(659.25, 659.25, 0.15, 'triangle', 0.22, 0.055);
    this.playTone(783.99, 783.99, 0.17, 'triangle', 0.24, 0.11);
    this.playTone(1046.5, 1174.66, 0.3, 'sine', 0.22, 0.165);
  }

  public playPowerUp(): void {
    this.playTone(392, 784, 0.22, 'sine', 0.22, 0);
    this.playTone(523.25, 1046.5, 0.28, 'triangle', 0.18, 0.05);
    this.playTone(1318.5, 1567.98, 0.26, 'sine', 0.14, 0.11);
  }

  public playExtraLife(): void {
    this.playTone(440, 440, 0.14, 'sine', 0.22, 0);
    this.playTone(554.37, 554.37, 0.14, 'sine', 0.22, 0.065);
    this.playTone(659.25, 880, 0.34, 'triangle', 0.24, 0.13);
  }

  public playShieldBlock(): void {
    this.playTone(987.77, 1479.98, 0.14, 'sine', 0.24, 0);
    this.playTone(659.25, 1318.5, 0.24, 'triangle', 0.16, 0.03);
  }

  public playStarMiss(): void {
    this.playTone(320, 210, 0.18, 'sine', 0.22, 0);
    this.playTone(230, 140, 0.26, 'triangle', 0.16, 0.07);
  }

  public playMeteorHit(): void {
    this.playTone(150, 48, 0.28, 'sawtooth', 0.24, 0);
    this.playTone(98, 38, 0.32, 'triangle', 0.28, 0.02);
  }

  public playWin(): void {
    this.playTone(523.25, 523.25, 0.22, 'triangle', 0.22, 0);
    this.playTone(659.25, 659.25, 0.22, 'triangle', 0.22, 0.09);
    this.playTone(783.99, 783.99, 0.24, 'triangle', 0.24, 0.18);
    this.playTone(1046.5, 1046.5, 0.55, 'sine', 0.26, 0.28);
  }

  public playLose(): void {
    this.playTone(392, 370, 0.24, 'triangle', 0.2, 0);
    this.playTone(349.23, 329.63, 0.26, 'triangle', 0.2, 0.16);
    this.playTone(293.66, 220, 0.48, 'sine', 0.22, 0.32);
  }

  public playUiClick(): void {
    this.playTone(640, 760, 0.06, 'sine', 0.12, 0);
  }
}
