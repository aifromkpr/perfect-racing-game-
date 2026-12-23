import { MusicSource } from './types';

interface StepChord {
  bassRoot: number; // Hz
  padNotes: number[]; // Hz
}

// Energetic synthwave minor progression (A minor -> F major -> C major -> G major)
const PROGRESSION: StepChord[] = [
  { bassRoot: 55.0, padNotes: [220.0, 261.63, 329.63] }, // Am
  { bassRoot: 43.65, padNotes: [174.61, 220.0, 261.63] }, // F
  { bassRoot: 65.41, padNotes: [196.0, 261.63, 329.63] }, // C
  { bassRoot: 49.0, padNotes: [196.0, 246.94, 293.66] }, // G
];

const BPM = 118;
const SIXTEENTH_SEC = 60 / BPM / 4; // ~0.127s
const LOOKAHEAD_MS = 35;
const SCHEDULE_AHEAD_SEC = 0.14;

/**
 * Offline-first background music manager supporting:
 * 1) Procedural Web Audio API synthwave driving loop (100% offline / APK-ready)
 * 2) Optional local packaged asset at /audio/bg-music.mp3 (auto-detected, non-HTML check)
 * 3) User-imported local .mp3 / .wav AudioBuffer track with seamless loop & ducking
 */
export class BackgroundMusicPlayer {
  private ctx: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private synthBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private sourceMode: MusicSource = 'default';
  private volume = 0.5;
  private duckLevel = 1.0;
  private duckResetTimer: number | null = null;
  private paused = false;
  private active = false; // true while playing/in-app after audio unlock

  // Procedural synthwave scheduler state
  private schedulerId: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  // Optional local asset (/audio/bg-music.mp3)
  private localAssetChecked = false;
  private localAssetBuffer: AudioBuffer | null = null;

  // User-imported custom track (.mp3 / .wav)
  private customBuffer: AudioBuffer | null = null;
  private customTrackName: string | null = null;
  private customObjectUrl: string | null = null;

  // Currently playing AudioBufferSourceNode (for local asset or custom track)
  private activeBufferSource: AudioBufferSourceNode | null = null;
  private activeBufferKind: 'local' | 'custom' | null = null;
  private bufferOffsetSec = 0;
  private bufferStartedAtCtxTime = 0;

  public attach(ctx: AudioContext, destination: AudioNode, noiseBuffer: AudioBuffer): void {
    this.ctx = ctx;
    this.noiseBuffer = noiseBuffer;

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0;
    this.musicBus.connect(destination);

    this.synthBus = ctx.createGain();
    this.synthBus.gain.value = 0.62;
    this.synthBus.connect(this.musicBus);

    this.active = true;
    this.applyGainSmooth(0.08);
    void this.probeLocalAssetOnce();
    this.syncPlayback();
  }

  private async probeLocalAssetOnce(): Promise<void> {
    if (this.localAssetChecked || !this.ctx) return;
    this.localAssetChecked = true;
    try {
      const res = await fetch('/audio/bg-music.mp3', { method: 'GET' });
      if (!res.ok) return;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      // Guard against SPA index.html fallback returning 200 OK
      if (contentType.includes('text/html') || contentType.includes('application/json')) {
        return;
      }
      const arr = await res.arrayBuffer();
      if (!arr || arr.byteLength < 1024 || !this.ctx) return;
      const decoded = await this.ctx.decodeAudioData(arr.slice(0));
      this.localAssetBuffer = decoded;
      if (this.sourceMode === 'default' && this.active) {
        this.syncPlayback();
      }
    } catch {
      // Optional asset missing or unsupported — fall back silently to procedural synthwave
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.min(1, Math.max(0, vol));
    this.applyGainSmooth(0.05);
  }

  public getVolume(): number {
    return this.volume;
  }

  public setSource(mode: MusicSource): void {
    if (this.sourceMode === mode) return;
    this.sourceMode = mode;
    this.syncPlayback();
  }

  public getSource(): MusicSource {
    return this.sourceMode;
  }

  public getCustomTrackName(): string | null {
    return this.customTrackName;
  }

  public hasCustomTrack(): boolean {
    return this.customBuffer !== null;
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    // Softly duck music volume inside the Pause menu (per spec)
    this.applyGainSmooth(0.09);
  }

  public duck(multiplier = 0.34, durationMs = 1100): void {
    this.duckLevel = Math.min(1, Math.max(0.1, multiplier));
    this.applyGainSmooth(0.04);
    if (this.duckResetTimer !== null) {
      window.clearTimeout(this.duckResetTimer);
    }
    this.duckResetTimer = window.setTimeout(() => {
      this.duckLevel = 1.0;
      this.applyGainSmooth(0.32);
      this.duckResetTimer = null;
    }, durationMs);
  }

  public async importCustomFile(file: File): Promise<string> {
    if (!this.ctx) {
      throw new Error('Audio not unlocked yet. Tap or press any key first.');
    }
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
      this.customObjectUrl = null;
    }
    // Create local object URL for browser compatibility + decode into AudioBuffer for rock-solid APK/looping
    this.customObjectUrl = URL.createObjectURL(file);
    const arr = await file.arrayBuffer();
    const decoded = await this.ctx.decodeAudioData(arr.slice(0));

    this.stopBufferSource(false);
    this.customBuffer = decoded;
    this.customTrackName = file.name;
    this.bufferOffsetSec = 0;
    this.sourceMode = 'custom';
    this.syncPlayback();
    return file.name;
  }

  public clearCustomTrack(): void {
    if (this.activeBufferKind === 'custom') {
      this.stopBufferSource(false);
    }
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
      this.customObjectUrl = null;
    }
    this.customBuffer = null;
    this.customTrackName = null;
    this.bufferOffsetSec = 0;
    if (this.sourceMode === 'custom') {
      this.sourceMode = 'default';
    }
    this.syncPlayback();
  }

  private applyGainSmooth(timeConstant = 0.08): void {
    if (!this.ctx || !this.musicBus) return;
    const pauseFactor = this.paused ? 0.34 : 1.0;
    const target =
      this.sourceMode === 'off' || !this.active
        ? 0
        : this.volume * 0.42 * this.duckLevel * pauseFactor;
    this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
  }

  private stopSynthScheduler(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private startSynthScheduler(): void {
    if (!this.ctx || this.schedulerId !== null) return;
    this.nextStepTime = Math.max(this.ctx.currentTime + 0.05, this.nextStepTime);
    this.schedulerId = window.setInterval(() => {
      if (!this.ctx || !this.synthBus || this.sourceMode !== 'default' || this.localAssetBuffer) {
        return;
      }
      while (this.nextStepTime < this.ctx.currentTime + SCHEDULE_AHEAD_SEC) {
        this.scheduleSynthStep(this.stepIndex, this.nextStepTime);
        this.nextStepTime += SIXTEENTH_SEC;
        this.stepIndex = (this.stepIndex + 1) % 64;
      }
    }, LOOKAHEAD_MS);
  }

  private stopBufferSource(rememberOffset = true): void {
    if (this.activeBufferSource && this.ctx) {
      if (rememberOffset) {
        const elapsed = Math.max(0, this.ctx.currentTime - this.bufferStartedAtCtxTime);
        const buf = this.activeBufferSource.buffer;
        if (buf && buf.duration > 0) {
          this.bufferOffsetSec = (this.bufferOffsetSec + elapsed) % buf.duration;
        }
      }
      try {
        this.activeBufferSource.stop();
        this.activeBufferSource.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.activeBufferSource = null;
    this.activeBufferKind = null;
  }

  private startBufferSource(buffer: AudioBuffer, kind: 'local' | 'custom'): void {
    if (!this.ctx || !this.musicBus) return;
    this.stopBufferSource(false);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(this.musicBus);

    const offset = buffer.duration > 0 ? this.bufferOffsetSec % buffer.duration : 0;
    this.bufferStartedAtCtxTime = this.ctx.currentTime;
    src.start(0, offset);
    this.activeBufferSource = src;
    this.activeBufferKind = kind;
  }

  private syncPlayback(): void {
    this.applyGainSmooth(0.06);
    if (!this.active || !this.ctx) return;

    if (this.sourceMode === 'off') {
      this.stopSynthScheduler();
      this.stopBufferSource(true);
      return;
    }

    if (this.sourceMode === 'custom') {
      this.stopSynthScheduler();
      if (this.customBuffer) {
        if (this.activeBufferKind !== 'custom') {
          this.startBufferSource(this.customBuffer, 'custom');
        }
      } else {
        // No custom file imported yet — gently fall back to default synthwave until user imports one
        if (this.localAssetBuffer) {
          if (this.activeBufferKind !== 'local') {
            this.startBufferSource(this.localAssetBuffer, 'local');
          }
        } else {
          this.stopBufferSource(false);
          this.startSynthScheduler();
        }
      }
      return;
    }

    // Default mode: prefer optional public/audio/bg-music.mp3 if present, otherwise procedural synthwave
    if (this.localAssetBuffer) {
      this.stopSynthScheduler();
      if (this.activeBufferKind !== 'local') {
        this.startBufferSource(this.localAssetBuffer, 'local');
      }
    } else {
      this.stopBufferSource(false);
      this.startSynthScheduler();
    }
  }

  private scheduleSynthStep(step: number, time: number): void {
    if (!this.ctx || !this.synthBus) return;
    const bar = Math.floor(step / 16) % PROGRESSION.length;
    const stepInBar = step % 16;
    const chord = PROGRESSION[bar];

    // 1. Punchy 4-on-the-floor kick
    if (stepInBar % 4 === 0) {
      this.triggerKick(time);
    }

    // 2. Tight snare/clap accent on beats 2 & 4
    if (stepInBar === 4 || stepInBar === 12) {
      this.triggerSnare(time);
    }

    // 3. Driving synthwave hi-hat groove (off-beat emphasis + subtle 16ths)
    if (stepInBar % 2 === 0 || stepInBar === 15) {
      const openAccent = stepInBar % 4 === 2;
      this.triggerHiHat(time, openAccent ? 0.11 : 0.045, openAccent ? 0.085 : 0.032);
    }

    // 4. Pulsing octave arpeggiated bassline (8th notes)
    if (stepInBar % 2 === 0) {
      const octaveBoost = stepInBar % 4 === 2 ? 2.0 : 1.0;
      const fifthBoost = stepInBar === 14 ? 1.5 : 1.0;
      this.triggerBass(time, chord.bassRoot * octaveBoost * fifthBoost);
    }

    // 5. Lush atmospheric pad chord (once per bar)
    if (stepInBar === 0) {
      this.triggerPadChord(time, chord.padNotes, SIXTEENTH_SEC * 16);
    }
  }

  private triggerKick(time: number): void {
    if (!this.ctx || !this.synthBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);

    gain.gain.setValueAtTime(0.46, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

    osc.connect(gain);
    gain.connect(this.synthBus);
    osc.start(time);
    osc.stop(time + 0.24);
  }

  private triggerSnare(time: number): void {
    if (!this.ctx || !this.synthBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1850;
    filter.Q.value = 0.85;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.synthBus);
    src.start(time);
    src.stop(time + 0.15);
  }

  private triggerHiHat(time: number, level: number, decay: number): void {
    if (!this.ctx || !this.synthBus || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7200;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + decay);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.synthBus);
    src.start(time);
    src.stop(time + decay + 0.02);
  }

  private triggerBass(time: number, freq: number): void {
    if (!this.ctx || !this.synthBus) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(640, time);
    filter.frequency.exponentialRampToValueAtTime(175, time + 0.18);
    filter.Q.value = 2.6;

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.24, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.23);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.synthBus);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  private triggerPadChord(time: number, notes: number[], durSec: number): void {
    if (!this.ctx || !this.synthBus) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, time);
    filter.frequency.linearRampToValueAtTime(1120, time + durSec * 0.45);
    filter.frequency.linearRampToValueAtTime(480, time + durSec);

    const chordGain = this.ctx.createGain();
    chordGain.gain.setValueAtTime(0.001, time);
    chordGain.gain.linearRampToValueAtTime(0.095, time + 0.25);
    chordGain.gain.setValueAtTime(0.085, time + durSec - 0.35);
    chordGain.gain.exponentialRampToValueAtTime(0.001, time + durSec);

    filter.connect(chordGain);
    chordGain.connect(this.synthBus);

    for (const freq of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      osc.detune.value = (Math.random() - 0.5) * 10;
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + durSec + 0.05);
    }
  }

  public dispose(): void {
    this.active = false;
    this.stopSynthScheduler();
    this.stopBufferSource(false);
    if (this.duckResetTimer !== null) {
      window.clearTimeout(this.duckResetTimer);
      this.duckResetTimer = null;
    }
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
      this.customObjectUrl = null;
    }
    this.ctx = null;
    this.musicBus = null;
    this.synthBus = null;
  }
}
