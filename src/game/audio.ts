import { MusicSource, VehicleId } from './types';
import { BackgroundMusicPlayer } from './music';

interface VehicleAudioProfile {
  baseFreq: number;
  maxFreq: number;
  detuneCents: number;
  osc1Type: OscillatorType;
  osc2Type: OscillatorType;
  osc2Mult: number;
  filterBase: number;
  filterRange: number;
  filterQ: number;
  gainScale: number;
}

const VEHICLE_AUDIO_PROFILES: Record<VehicleId, VehicleAudioProfile> = {
  apex_gt: {
    // Sharp exotic high-rev supercar whine
    baseFreq: 68,
    maxFreq: 215,
    detuneCents: 9,
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    osc2Mult: 2.0,
    filterBase: 360,
    filterRange: 1650,
    filterQ: 3.4,
    gainScale: 1.0,
  },
  apex_classic: {
    // Deep rumbling V8 muscle growl
    baseFreq: 38,
    maxFreq: 122,
    detuneCents: 14,
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    osc2Mult: 1.5,
    filterBase: 190,
    filterRange: 880,
    filterQ: 2.2,
    gainScale: 1.15,
  },
  interceptor: {
    // Punchy cruiser V8 tone
    baseFreq: 48,
    maxFreq: 152,
    detuneCents: 10,
    osc1Type: 'sawtooth',
    osc2Type: 'triangle',
    osc2Mult: 2.0,
    filterBase: 260,
    filterRange: 1080,
    filterQ: 2.4,
    gainScale: 1.05,
  },
  cyber_blade: {
    // Futuristic electric turbine hum
    baseFreq: 98,
    maxFreq: 320,
    detuneCents: 6,
    osc1Type: 'triangle',
    osc2Type: 'sine',
    osc2Mult: 1.5,
    filterBase: 480,
    filterRange: 1900,
    filterQ: 4.5,
    gainScale: 0.92,
  },
};

export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private music = new BackgroundMusicPlayer();

  // Dual detuned engine oscillators + low-pass filter
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Nitro whoosh noise + continuous sub-bass rumble
  private nitroFilter: BiquadFilterNode | null = null;
  private nitroNoiseGain: GainNode | null = null;
  private nitroSubOsc: OscillatorNode | null = null;
  private nitroSubGain: GainNode | null = null;
  private wasNitroActive = false;

  // Wind rush
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // High-frequency resonant tire screech (hard brake / drift)
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  // Hold-to-honk dual-tone automotive horn
  private hornActive = false;
  private hornGain: GainNode | null = null;
  private hornFilter: BiquadFilterNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornStopTimer: number | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private vehicleId: VehicleId = 'apex_gt';
  private muted = false;
  private masterVolume = 0.72;
  private sfxVolume = 0.85;
  private musicVolume = 0.5;
  private musicSource: MusicSource = 'default';
  private musicPaused = false;
  private initialized = false;

  // Simulated gear tracking (~60 km/h steps) for crisp shift pitch drop + pop/whoosh
  private lastSimGear = 1;
  private shiftDropAmount = 0;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      // Single Master GainNode controlled by top-right Mute + Settings Master Volume slider
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume * 0.58;
      this.masterGain.connect(this.ctx.destination);

      // Dedicated Engine & SFX bus feeding masterGain (balanced independently from music)
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      // Shared white noise buffer for nitro, wind, tire screech, sparks, impacts, music percussion
      const sampleRate = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const profile = VEHICLE_AUDIO_PROFILES[this.vehicleId];

      // --- 1. Dual detuned engine synth (sawtooth + triangle) -> low-pass filter ---
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = profile.filterBase;
      this.engineFilter.Q.value = profile.filterQ;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = profile.osc1Type;
      this.engineOsc1.frequency.value = profile.baseFreq;
      this.engineOsc1.detune.value = -profile.detuneCents;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = profile.osc2Type;
      this.engineOsc2.frequency.value = profile.baseFreq * profile.osc2Mult;
      this.engineOsc2.detune.value = profile.detuneCents;

      const osc2Mix = this.ctx.createGain();
      osc2Mix.gain.value = 0.65;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(osc2Mix);
      osc2Mix.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.sfxGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // --- 2. Nitro boost bandpass noise + low sub-bass punch ---
      const nitroSrc = this.ctx.createBufferSource();
      nitroSrc.buffer = this.noiseBuffer;
      nitroSrc.loop = true;

      this.nitroFilter = this.ctx.createBiquadFilter();
      this.nitroFilter.type = 'bandpass';
      this.nitroFilter.frequency.value = 720;
      this.nitroFilter.Q.value = 0.75;

      this.nitroNoiseGain = this.ctx.createGain();
      this.nitroNoiseGain.gain.value = 0;

      nitroSrc.connect(this.nitroFilter);
      this.nitroFilter.connect(this.nitroNoiseGain);
      this.nitroNoiseGain.connect(this.sfxGain);
      nitroSrc.start();

      this.nitroSubOsc = this.ctx.createOscillator();
      this.nitroSubOsc.type = 'sine';
      this.nitroSubOsc.frequency.value = 54;
      this.nitroSubGain = this.ctx.createGain();
      this.nitroSubGain.gain.value = 0;
      this.nitroSubOsc.connect(this.nitroSubGain);
      this.nitroSubGain.connect(this.sfxGain);
      this.nitroSubOsc.start();

      // --- 3. Wind rush ---
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 300;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;

      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.sfxGain);
      windSrc.start();

      // --- 4. High-frequency resonant tire screech (hard brake / drift) ---
      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = this.noiseBuffer;
      screechSrc.loop = true;

      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.value = 1650;
      this.screechFilter.Q.value = 9.2;

      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;

      screechSrc.connect(this.screechFilter);
      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.sfxGain);
      screechSrc.start();

      // --- 5. Attach offline-ready background music player ---
      this.music.setVolume(this.musicVolume);
      this.music.setSource(this.musicSource);
      this.music.setPaused(this.musicPaused);
      this.music.attach(this.ctx, this.masterGain, this.noiseBuffer);

      this.initialized = true;
    } catch {
      // Fail silently if Web Audio is unavailable
    }
  }

  public setVehicleProfile(id: VehicleId): void {
    this.vehicleId = id;
    if (!this.initialized || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) {
      return;
    }
    const profile = VEHICLE_AUDIO_PROFILES[id];
    this.engineOsc1.type = profile.osc1Type;
    this.engineOsc2.type = profile.osc2Type;
    this.engineOsc1.detune.value = -profile.detuneCents;
    this.engineOsc2.detune.value = profile.detuneCents;
    this.engineFilter.Q.value = profile.filterQ;
  }

  public setVolume(volume: number): void {
    this.masterVolume = Math.min(1, Math.max(0, volume));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume * 0.58, this.ctx.currentTime, 0.04);
    }
  }

  public getVolume(): number {
    return this.masterVolume;
  }

  public setSfxVolume(volume: number): void {
    this.sfxVolume = Math.min(1, Math.max(0, volume));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
    }
  }

  public setMusicVolume(volume: number): void {
    this.musicVolume = Math.min(1, Math.max(0, volume));
    this.music.setVolume(this.musicVolume);
  }

  public setMusicSource(source: MusicSource): void {
    this.musicSource = source;
    this.music.setSource(source);
  }

  public setMusicPaused(paused: boolean): void {
    this.musicPaused = paused;
    this.music.setPaused(paused);
  }

  public duckMusic(multiplier = 0.34, durationMs = 1100): void {
    this.music.duck(multiplier, durationMs);
  }

  public async importCustomMusic(file: File): Promise<string> {
    this.unlock();
    const name = await this.music.importCustomFile(file);
    this.musicSource = 'custom';
    return name;
  }

  public clearCustomMusic(): void {
    this.music.clearCustomTrack();
    if (this.musicSource === 'custom') {
      this.musicSource = 'default';
    }
  }

  public getCustomMusicName(): string | null {
    return this.music.getCustomTrackName();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume * 0.58, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Realistic dual-tone automotive Horn synthesized per garage vehicle */
  public setHornActive(active: boolean): void {
    if (active) this.unlock();
    if (!this.initialized || !this.ctx || !this.sfxGain) return;
    if (active === this.hornActive) return;
    this.hornActive = active;

    const t = this.ctx.currentTime;
    if (!active) {
      if (this.hornGain) {
        this.hornGain.gain.cancelScheduledValues(t);
        this.hornGain.gain.setTargetAtTime(0.0001, t, 0.032);
      }
      if (this.hornStopTimer !== null) {
        window.clearTimeout(this.hornStopTimer);
      }
      const osc1 = this.hornOsc1;
      const osc2 = this.hornOsc2;
      this.hornOsc1 = null;
      this.hornOsc2 = null;
      this.hornGain = null;
      this.hornFilter = null;
      this.hornStopTimer = window.setTimeout(() => {
        try {
          osc1?.stop();
          osc2?.stop();
          osc1?.disconnect();
          osc2?.disconnect();
        } catch {
          // already stopped
        }
        this.hornStopTimer = null;
      }, 140);
      return;
    }

    if (this.muted) return;
    if (this.hornStopTimer !== null) {
      window.clearTimeout(this.hornStopTimer);
      this.hornStopTimer = null;
    }

    // Per-vehicle dual-tone pitch character
    const hornProfiles: Record<
      VehicleId,
      { f1: number; f2: number; type1: OscillatorType; type2: OscillatorType; filterHz: number; q: number; yelp?: boolean; pulse?: boolean }
    > = {
      apex_gt: { f1: 420, f2: 528, type1: 'sawtooth', type2: 'triangle', filterHz: 1120, q: 1.4 },
      interceptor: { f1: 440, f2: 554, type1: 'sawtooth', type2: 'square', filterHz: 1280, q: 1.8, yelp: true },
      cyber_blade: { f1: 195, f2: 292.5, type1: 'triangle', type2: 'sawtooth', filterHz: 780, q: 2.8, pulse: true },
      apex_classic: { f1: 308, f2: 388, type1: 'sawtooth', type2: 'sawtooth', filterHz: 880, q: 1.3 },
    };
    const cfg = hornProfiles[this.vehicleId];

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cfg.filterHz, t);
    filter.Q.value = cfg.q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.36, t + 0.022);

    const osc1 = this.ctx.createOscillator();
    osc1.type = cfg.type1;
    osc1.frequency.setValueAtTime(cfg.f1, t);
    osc1.detune.value = -5;

    const osc2 = this.ctx.createOscillator();
    osc2.type = cfg.type2;
    osc2.frequency.setValueAtTime(cfg.f2, t);
    osc2.detune.value = 5;

    if (cfg.yelp) {
      // Brief police horn/yelp chirp on press
      osc1.frequency.exponentialRampToValueAtTime(cfg.f1 * 1.42, t + 0.14);
      osc1.frequency.exponentialRampToValueAtTime(cfg.f1 * 1.05, t + 0.28);
      osc2.frequency.exponentialRampToValueAtTime(cfg.f2 * 1.42, t + 0.14);
      osc2.frequency.exponentialRampToValueAtTime(cfg.f2 * 1.05, t + 0.28);
    } else if (cfg.pulse) {
      // Futuristic bass-pulse sweep
      filter.frequency.exponentialRampToValueAtTime(cfg.filterHz * 1.85, t + 0.12);
      filter.frequency.exponentialRampToValueAtTime(cfg.filterHz * 0.9, t + 0.34);
    }

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc1.start(t);
    osc2.start(t);

    this.hornOsc1 = osc1;
    this.hornOsc2 = osc2;
    this.hornFilter = filter;
    this.hornGain = gain;
  }

  /** Sharpened Nitro ignition transient punch + turbine sweep */
  private playNitroPunch(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.26);
    gain.gain.setValueAtTime(0.56, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.29);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.31);

    // Crisp ignition whoosh burst so Nitro pops cleanly over music
    const burst = this.ctx.createBufferSource();
    burst.buffer = this.noiseBuffer;
    const bf = this.ctx.createBiquadFilter();
    bf.type = 'bandpass';
    bf.frequency.setValueAtTime(520, t);
    bf.frequency.exponentialRampToValueAtTime(2400, t + 0.18);
    bf.Q.value = 1.4;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.001, t);
    bg.gain.linearRampToValueAtTime(0.42, t + 0.025);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    burst.connect(bf);
    bf.connect(bg);
    bg.connect(this.sfxGain);
    burst.start(t);
    burst.stop(t + 0.3);
  }

  /** Subtle exhaust pop + brief wastegate whoosh on upshift */
  private playGearShiftPop(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;

    const pop = this.ctx.createOscillator();
    const pg = this.ctx.createGain();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(190, t);
    pop.frequency.exponentialRampToValueAtTime(52, t + 0.085);
    pg.gain.setValueAtTime(0.24, t);
    pg.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    pop.connect(pg);
    pg.connect(this.sfxGain);
    pop.start(t);
    pop.stop(t + 0.11);

    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const hf = this.ctx.createBiquadFilter();
    hf.type = 'bandpass';
    hf.frequency.setValueAtTime(2200, t);
    hf.frequency.exponentialRampToValueAtTime(980, t + 0.14);
    hf.Q.value = 2.1;
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.001, t);
    hg.gain.linearRampToValueAtTime(0.14, t + 0.015);
    hg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    hiss.connect(hf);
    hf.connect(hg);
    hg.connect(this.sfxGain);
    hiss.start(t);
    hiss.stop(t + 0.18);
  }

  public update(params: {
    speedKmh: number;
    rpmRatio: number;
    throttle: boolean;
    nitroActive: boolean;
    drifting: boolean;
    braking?: boolean;
    active: boolean;
  }): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineOsc1 ||
      !this.engineOsc2 ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.nitroNoiseGain ||
      !this.nitroFilter ||
      !this.nitroSubOsc ||
      !this.nitroSubGain ||
      !this.windGain ||
      !this.windFilter ||
      !this.screechGain ||
      !this.screechFilter
    ) {
      return;
    }

    const t = this.ctx.currentTime;
    const profile = VEHICLE_AUDIO_PROFILES[this.vehicleId];
    const isMoving = params.active && params.speedKmh >= 1;
    const speedNorm = isMoving ? Math.min(1, Math.max(0, params.speedKmh / 320)) : 0;

    // Simulated gear shifts every ~60 km/h with subtle momentary pitch drop + pop/whoosh
    if (isMoving) {
      const simGear = Math.min(6, Math.max(1, Math.floor(params.speedKmh / 60) + 1));
      if (simGear > this.lastSimGear && params.speedKmh > 45) {
        this.shiftDropAmount = 0.28;
        this.playGearShiftPop();
      }
      this.lastSimGear = simGear;
      this.shiftDropAmount *= 0.86;
    } else {
      this.lastSimGear = 1;
      this.shiftDropAmount = 0;
    }

    const gearLocalRatio = isMoving ? (params.speedKmh % 60) / 60 : 0;
    const blendedRpm = isMoving
      ? Math.max(
          0,
          Math.min(1.15, params.rpmRatio * 0.45 + gearLocalRatio * 0.4 + speedNorm * 0.35 - this.shiftDropAmount),
        )
      : 0;

    const freq =
      profile.baseFreq +
      blendedRpm * (profile.maxFreq - profile.baseFreq) +
      (isMoving && params.nitroActive ? 26 : 0);

    this.engineOsc1.frequency.setTargetAtTime(freq, t, 0.045);
    this.engineOsc2.frequency.setTargetAtTime(freq * profile.osc2Mult, t, 0.045);

    const filterFreq = isMoving
      ? profile.filterBase +
        blendedRpm * profile.filterRange +
        (params.throttle ? 320 : 0) +
        (params.nitroActive ? 740 : 0)
      : profile.filterBase * 0.78;
    this.engineFilter.frequency.setTargetAtTime(filterFreq, t, 0.055);

    const engineVol = isMoving
      ? (0.095 + (params.throttle ? 0.11 : 0.035) + speedNorm * 0.06) * profile.gainScale
      : 0;
    this.engineGain.gain.setTargetAtTime(engineVol, t, isMoving ? 0.07 : 0.055);

    // One-shot low sub-bass punch when Nitro engages
    if (isMoving && params.nitroActive && !this.wasNitroActive) {
      this.playNitroPunch();
    }
    this.wasNitroActive = isMoving && params.nitroActive;

    // Continuous nitro bandpass whoosh + sub rumble
    this.nitroFilter.frequency.setTargetAtTime(
      isMoving && params.nitroActive ? 860 + speedNorm * 580 : 420,
      t,
      0.07,
    );
    this.nitroNoiseGain.gain.setTargetAtTime(
      isMoving && params.nitroActive ? 0.38 : 0,
      t,
      0.05,
    );
    this.nitroSubOsc.frequency.setTargetAtTime(
      isMoving && params.nitroActive ? 48 + speedNorm * 18 : 42,
      t,
      0.08,
    );
    this.nitroSubGain.gain.setTargetAtTime(
      isMoving && params.nitroActive ? 0.22 : 0,
      t,
      0.06,
    );

    // Wind rush
    this.windFilter.frequency.setTargetAtTime(220 + speedNorm * 1450, t, 0.08);
    this.windGain.gain.setTargetAtTime(
      isMoving ? speedNorm * speedNorm * 0.19 : 0,
      t,
      0.08,
    );

    // Tire screech on drifting OR hard braking at high speed
    const screechActive =
      isMoving &&
      ((params.drifting && params.speedKmh > 30) ||
        (Boolean(params.braking) && params.speedKmh > 85));
    const screechLevel = screechActive
      ? (params.drifting ? 0.12 : 0.075) * Math.min(1, params.speedKmh / 150)
      : 0;
    this.screechFilter.frequency.setTargetAtTime(
      params.drifting ? 1580 + speedNorm * 280 : 1850,
      t,
      0.05,
    );
    this.screechGain.gain.setTargetAtTime(screechLevel, t, 0.04);
  }

  /** Metallic crackling scrape burst + thud on soft guardrail bounce */
  public playGuardrailBump(intensity = 0.6): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const strength = Math.min(1, Math.max(0.2, intensity));

    // Low metallic thud
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(140, t);
    thud.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    thudGain.gain.setValueAtTime(0.24 + strength * 0.26, t);
    thudGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    thud.connect(thudGain);
    thudGain.connect(this.sfxGain);
    thud.start(t);
    thud.stop(t + 0.19);

    // Metallic crackling sparks scrape burst
    const scrape = this.ctx.createBufferSource();
    scrape.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3200, t);
    filter.frequency.exponentialRampToValueAtTime(1400, t + 0.22);
    filter.Q.value = 3.2;

    const scrapeGain = this.ctx.createGain();
    scrapeGain.gain.setValueAtTime(0.22 + strength * 0.24, t);
    scrapeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

    scrape.connect(filter);
    filter.connect(scrapeGain);
    scrapeGain.connect(this.sfxGain);
    scrape.start(t);
    scrape.stop(t + 0.25);
  }

  /** Sharpened fast stereo-panned Doppler near-miss swoosh */
  public playNearMiss(pan = 0): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2450, t);
    filter.frequency.exponentialRampToValueAtTime(320, t + 0.34);
    filter.Q.value = 2.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.62, t + 0.065);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      const clampedPan = Math.min(1, Math.max(-1, pan));
      panner.pan.setValueAtTime(clampedPan * 0.9, t);
      panner.pan.linearRampToValueAtTime(-clampedPan * 0.9, t + 0.34);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(this.sfxGain);
    } else {
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
    }

    src.start(t);
    src.stop(t + 0.38);
  }

  /** Punchy low-end crash thud + short metallic crunch burst (ducks music) */
  public playCrashImpact(intensity = 0.85): void {
    this.duckMusic(0.32, 1100);
    if (!this.initialized || !this.ctx || !this.sfxGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const strength = Math.min(1, Math.max(0.3, intensity));

    const boom = this.ctx.createOscillator();
    const boomGain = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(118, t);
    boom.frequency.exponentialRampToValueAtTime(28, t + 0.34);
    boomGain.gain.setValueAtTime(0.54 * strength, t);
    boomGain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    boom.connect(boomGain);
    boomGain.connect(this.sfxGain);
    boom.start(t);
    boom.stop(t + 0.38);

    const crunch = this.ctx.createBufferSource();
    crunch.buffer = this.noiseBuffer;
    const crunchFilter = this.ctx.createBiquadFilter();
    crunchFilter.type = 'bandpass';
    crunchFilter.frequency.setValueAtTime(1550, t);
    crunchFilter.frequency.exponentialRampToValueAtTime(420, t + 0.28);
    crunchFilter.Q.value = 1.2;

    const crunchGain = this.ctx.createGain();
    crunchGain.gain.setValueAtTime(0.45 * strength, t);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

    crunch.connect(crunchFilter);
    crunchFilter.connect(crunchGain);
    crunchGain.connect(this.sfxGain);
    crunch.start(t);
    crunch.stop(t + 0.32);
  }

  /** Bright rising synth chime / arcade power-up ping for Boost Pads / Nitro Orbs */
  public playPickupChime(): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [587.33, 880, 1174.66]; // D5 -> A5 -> D6
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const start = t + i * 0.045;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.32, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.32);
    });
  }

  /** Short uplifting 3-note chord chime for Mission Complete */
  public playMissionComplete(): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const start = t + idx * 0.06;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.28, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.68);
    });
  }

  /** Crisp sparkling chime for Checkpoint & zone transitions */
  public playZoneTransition(): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    [523.25, 783.99, 1046.5].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 2 ? 'triangle' : 'sine';
      const start = t + idx * 0.055;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(idx === 2 ? 0.34 : 0.28, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.56);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + 0.58);
    });
  }

  /** Crisp Interceptor police siren chirp */
  public playSirenChirp(): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(1420, t + 0.14);
    osc.frequency.exponentialRampToValueAtTime(680, t + 0.28);

    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 2.0;

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.28, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  public dispose(): void {
    this.setHornActive(false);
    this.music.dispose();
    if (this.hornStopTimer !== null) {
      window.clearTimeout(this.hornStopTimer);
      this.hornStopTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
