import { useEffect, useRef, useState } from 'react';
import {
  Car,
  Check,
  Flag,
  Home,
  Move,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Share2,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HighwayRaceEngine } from './game/engine';
import {
  ControlMode,
  GraphicsQuality,
  HudSnapshot,
  InputState,
  MusicSource,
  TouchHudLayout,
  VEHICLE_SPECS,
  VehicleId,
} from './game/types';
import { GaragePanel } from './components/GaragePanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsPanel } from './components/SettingsPanel';
import {
  DEFAULT_TOUCH_LAYOUT,
  TouchControlsOverlay,
} from './components/TouchControlsOverlay';
import {
  evaluateMissionProgress,
  MISSIONS,
  MissionsPanel,
} from './components/MissionsPanel';

const STORAGE_TOUCH_LAYOUT_KEY = 'apex_straight_touch_layout_v1';
const STORAGE_CONTROL_MODE_KEY = 'apex_straight_control_mode_v1';
const STORAGE_GRAPHICS_KEY = 'apex_straight_graphics_v1';
const STORAGE_VOLUME_KEY = 'apex_straight_volume_v1';
const STORAGE_SFX_VOLUME_KEY = 'apex_straight_sfx_volume_v1';
const STORAGE_MUSIC_VOLUME_KEY = 'apex_straight_music_volume_v1';
const STORAGE_MUSIC_SOURCE_KEY = 'apex_straight_music_source_v1';
const STORAGE_MISSIONS_KEY = 'apex_straight_completed_missions_v1';
const STORAGE_VEHICLE_KEY = 'apex_straight_vehicle_v1';
const CHECKPOINT_STEP_M = 1500;
const SHARED_APP_URL = 'https://ais-pre-ey2x74pzoel2jutr4wlnuq-948191291879.asia-east1.run.app';

function loadSelectedVehicle(): VehicleId {
  try {
    const raw = localStorage.getItem(STORAGE_VEHICLE_KEY);
    if (VEHICLE_SPECS.some((s) => s.id === raw)) {
      return raw as VehicleId;
    }
  } catch {
    // ignore
  }
  return 'apex_gt';
}

function loadTouchLayout(): TouchHudLayout {
  try {
    const raw = localStorage.getItem(STORAGE_TOUCH_LAYOUT_KEY);
    if (!raw) return DEFAULT_TOUCH_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<TouchHudLayout>;
    return {
      left: { ...DEFAULT_TOUCH_LAYOUT.left, ...(parsed.left ?? {}) },
      right: { ...DEFAULT_TOUCH_LAYOUT.right, ...(parsed.right ?? {}) },
      horn: { ...DEFAULT_TOUCH_LAYOUT.horn, ...(parsed.horn ?? {}) },
      gas: { ...DEFAULT_TOUCH_LAYOUT.gas, ...(parsed.gas ?? {}) },
      brake: { ...DEFAULT_TOUCH_LAYOUT.brake, ...(parsed.brake ?? {}) },
      nitro: { ...DEFAULT_TOUCH_LAYOUT.nitro, ...(parsed.nitro ?? {}) },
      handbrake: { ...DEFAULT_TOUCH_LAYOUT.handbrake, ...(parsed.handbrake ?? {}) },
    };
  } catch {
    return DEFAULT_TOUCH_LAYOUT;
  }
}

function loadCompletedMissions(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_MISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0.14,
  nitro: 100,
  nitroActive: false,
  braking: false,
  drifting: false,
  distanceM: 0,
  runTimeSec: 0,
  bestSpeedKmh: 0,
  best1kTimeSec: null,
  started: false,
  guardrailFlash: 0,
  customCarName: null,
  customRoadName: null,
  glbError: null,
  continuousNitroSec: 0,
  cleanDistanceM: 0,
  beatPeakSpeed: false,
  stormDistanceM: 145,
  stormCloseRatio: 0,
  stormCaught: false,
  nextCheckpointM: 1500,
  checkpointsCleared: 0,
  checkpointFlash: 0,
  boostPadFlash: 0,
  bonusTimeSec: 0,
  nearMissCount: 0,
  lastEventLabel: null,
  lastEventSeq: 0,
};

const SPEED_RAY_ANGLES = [
  -26, -18, -11, -5, 4, 11, 19, 27, 154, 162, 169, 176, 185, 192, 199, 206,
];

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HighwayRaceEngine | null>(null);
  const carFileInputRef = useRef<HTMLInputElement | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState<VehicleId>(loadSelectedVehicle);

  // Settings, draggable touch HUD, and missions state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [masterVolume, setMasterVolume] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_VOLUME_KEY));
      return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.72;
    } catch {
      return 0.72;
    }
  });
  const [sfxVolume, setSfxVolume] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_SFX_VOLUME_KEY));
      return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.85;
    } catch {
      return 0.85;
    }
  });
  const [musicVolume, setMusicVolume] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_MUSIC_VOLUME_KEY));
      return Number.isFinite(saved) && saved >= 0 && saved <= 1 ? saved : 0.5;
    } catch {
      return 0.5;
    }
  });
  const [musicSource, setMusicSource] = useState<MusicSource>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_MUSIC_SOURCE_KEY);
      if (saved === 'default' || saved === 'custom' || saved === 'off') return saved;
    } catch {
      // ignore
    }
    return 'default';
  });
  const [customMusicName, setCustomMusicName] = useState<string | null>(null);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [controlMode, setControlMode] = useState<ControlMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CONTROL_MODE_KEY);
      if (saved === 'keyboard' || saved === 'touch') return saved;
    } catch {
      // ignore
    }
    return 'touch';
  });
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_GRAPHICS_KEY);
      if (saved === 'low' || saved === 'medium' || saved === 'high') return saved;
    } catch {
      // ignore
    }
    return 'high';
  });
  const [touchLayout, setTouchLayout] = useState<TouchHudLayout>(loadTouchLayout);
  const [editLayoutMode, setEditLayoutMode] = useState(false);

  const [missionsOpen, setMissionsOpen] = useState(false);
  const [selectedMissionId, setSelectedMissionId] = useState(MISSIONS[0].id);
  const [completedMissionIds, setCompletedMissionIds] = useState<string[]>(loadCompletedMissions);
  const [missionToast, setMissionToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const shareTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new HighwayRaceEngine(
      mount,
      (snapshot) => {
        setHud(snapshot);
      },
      selectedVehicleId,
    );
    engine.setMasterVolume(masterVolume);
    engine.setSfxVolume(sfxVolume);
    engine.setMusicVolume(musicVolume);
    engine.setMusicSource(musicSource === 'custom' ? 'default' : musicSource);
    engine.setGraphicsQuality(graphicsQuality);
    engineRef.current = engine;

    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (shareTimerRef.current) {
        window.clearTimeout(shareTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pause car input while editing touch button layout
  useEffect(() => {
    engineRef.current?.setInputPaused(editLayoutMode);
  }, [editLayoutMode]);

  // Sync game pause state with engine
  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  // Evaluate mission completions in real time & persist to localStorage
  useEffect(() => {
    if (!hud.started) return;
    const newlyCompleted: string[] = [];
    for (const mission of MISSIONS) {
      if (completedMissionIds.includes(mission.id)) continue;
      const status = evaluateMissionProgress(mission, hud);
      if (status.done) {
        newlyCompleted.push(mission.id);
      }
    }
    if (newlyCompleted.length > 0) {
      setCompletedMissionIds((prev) => {
        const next = Array.from(new Set([...prev, ...newlyCompleted]));
        try {
          localStorage.setItem(STORAGE_MISSIONS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      const first = MISSIONS.find((m) => m.id === newlyCompleted[0]);
      if (first) {
        setMissionToast(first.title);
        engineRef.current?.playMissionCompleteSfx();
        if (toastTimerRef.current) {
          window.clearTimeout(toastTimerRef.current);
        }
        toastTimerRef.current = window.setTimeout(() => {
          setMissionToast(null);
        }, 3200);
      }
    }
  }, [hud, completedMissionIds]);

  const handleStart = () => {
    setPaused(false);
    setGarageOpen(false);
    setSettingsOpen(false);
    setMissionsOpen(false);
    engineRef.current?.startGame();
  };

  const handleSelectVehicle = (id: VehicleId) => {
    setSelectedVehicleId(id);
    engineRef.current?.setVehicle(id);
    try {
      localStorage.setItem(STORAGE_VEHICLE_KEY, id);
    } catch {
      // ignore
    }
  };

  const handleReset = () => {
    setPaused(false);
    engineRef.current?.resetRun();
  };

  const handleTogglePause = () => {
    setPaused((prev) => {
      const next = !prev;
      if (next) {
        setSettingsOpen(false);
        setMissionsOpen(false);
      }
      return next;
    });
  };

  const handleBackToLobby = () => {
    setPaused(false);
    setSettingsOpen(false);
    setMissionsOpen(false);
    setEditLayoutMode(false);
    setGarageOpen(false);
    engineRef.current?.returnToLobby();
  };

  const handleShare = async () => {
    const host = window.location.hostname;
    const isPrivateDevHost =
      host.startsWith('ais-dev-') || host === 'localhost' || host === '127.0.0.1';
    const shareUrl = isPrivateDevHost ? SHARED_APP_URL : `${window.location.origin}/`;
    const shareData = {
      title: 'Apex Straight — Outrun the Horizon',
      text: 'Can you outrun the horizon storm at 300+ km/h? Play Apex Straight!',
      url: shareUrl,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
    } catch {
      // User dismissed native share sheet or unsupported — fallback to clipboard below
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const input = document.createElement('input');
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }
    setShareCopied(true);
    if (shareTimerRef.current) {
      window.clearTimeout(shareTimerRef.current);
    }
    shareTimerRef.current = window.setTimeout(() => {
      setShareCopied(false);
    }, 2200);
  };

  const handleMuteToggle = () => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  };

  const handleCarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await engineRef.current?.loadCustomCarGLB(file);
  };

  const handleChangeVolume = (volume: number) => {
    setMasterVolume(volume);
    engineRef.current?.setMasterVolume(volume);
    try {
      localStorage.setItem(STORAGE_VOLUME_KEY, String(volume));
    } catch {
      // ignore
    }
  };

  const handleChangeSfxVolume = (volume: number) => {
    setSfxVolume(volume);
    engineRef.current?.setSfxVolume(volume);
    try {
      localStorage.setItem(STORAGE_SFX_VOLUME_KEY, String(volume));
    } catch {
      // ignore
    }
  };

  const handleChangeMusicVolume = (volume: number) => {
    setMusicVolume(volume);
    engineRef.current?.setMusicVolume(volume);
    try {
      localStorage.setItem(STORAGE_MUSIC_VOLUME_KEY, String(volume));
    } catch {
      // ignore
    }
  };

  const handleChangeMusicSource = (source: MusicSource) => {
    setMusicError(null);
    setMusicSource(source);
    engineRef.current?.setMusicSource(source);
    try {
      localStorage.setItem(STORAGE_MUSIC_SOURCE_KEY, source);
    } catch {
      // ignore
    }
  };

  const handleImportMusic = async (file: File) => {
    setMusicError(null);
    try {
      const name = await engineRef.current?.importCustomMusic(file);
      if (name) {
        setCustomMusicName(name);
        setMusicSource('custom');
        try {
          localStorage.setItem(STORAGE_MUSIC_SOURCE_KEY, 'custom');
        } catch {
          // ignore
        }
      }
    } catch {
      setMusicError('Could not decode audio file. Please pick a valid .mp3 or .wav track.');
    }
  };

  const handleClearCustomMusic = () => {
    setMusicError(null);
    engineRef.current?.clearCustomMusic();
    setCustomMusicName(null);
    if (musicSource === 'custom') {
      setMusicSource('default');
      try {
        localStorage.setItem(STORAGE_MUSIC_SOURCE_KEY, 'default');
      } catch {
        // ignore
      }
    }
  };

  const handleChangeControlMode = (mode: ControlMode) => {
    setControlMode(mode);
    if (mode !== 'touch' && editLayoutMode) {
      setEditLayoutMode(false);
    }
    try {
      localStorage.setItem(STORAGE_CONTROL_MODE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const handleChangeGraphicsQuality = (quality: GraphicsQuality) => {
    setGraphicsQuality(quality);
    engineRef.current?.setGraphicsQuality(quality);
    try {
      localStorage.setItem(STORAGE_GRAPHICS_KEY, quality);
    } catch {
      // ignore
    }
  };

  const handleChangeTouchLayout = (next: TouchHudLayout) => {
    setTouchLayout(next);
    try {
      localStorage.setItem(STORAGE_TOUCH_LAYOUT_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleResetHudLayout = () => {
    setTouchLayout(DEFAULT_TOUCH_LAYOUT);
    try {
      localStorage.setItem(STORAGE_TOUCH_LAYOUT_KEY, JSON.stringify(DEFAULT_TOUCH_LAYOUT));
    } catch {
      // ignore
    }
  };

  const handleToggleEditLayout = () => {
    setEditLayoutMode((prev) => {
      const next = !prev;
      if (next) {
        setControlMode('touch');
        setSettingsOpen(false);
        setMissionsOpen(false);
      }
      return next;
    });
  };

  const handleTouchInput = (key: keyof InputState, active: boolean) => {
    engineRef.current?.setTouchControl(key, active);
  };

  const nitroLow = hud.nitro < 20;
  const stageNumber = hud.checkpointsCleared + 1;
  const stageStartM = hud.checkpointsCleared * CHECKPOINT_STEP_M;
  const stageProgressM = Math.max(0, Math.min(CHECKPOINT_STEP_M, hud.distanceM - stageStartM));
  const stagePct = (stageProgressM / CHECKPOINT_STEP_M) * 100;
  const scorePts =
    Math.floor(hud.distanceM * 0.5) +
    hud.checkpointsCleared * 500 +
    hud.nearMissCount * 150 +
    completedMissionIds.length * 1000;

  return (
    <div className="relative w-[100vw] h-[100dvh] overflow-hidden touch-none select-none overscroll-none bg-[#090b10] text-white">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {/* Hidden local GLB file input for Garage vehicle selector */}
      <input
        ref={carFileInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={handleCarFileChange}
      />

      {/* Subtle radial edge speed lines overlay when Nitro is active */}
      {hud.started && hud.nitroActive && !paused && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden z-10"
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 52%, transparent 46%, rgba(56, 189, 248, 0.14) 84%, rgba(14, 165, 233, 0.24) 100%)',
            }}
          />
          {SPEED_RAY_ANGLES.map((deg, i) => (
            <div
              key={deg}
              className="nitro-speed-ray absolute left-1/2 top-1/2 h-[2px] w-[26vw] origin-left bg-gradient-to-r from-transparent via-sky-200/75 to-sky-400/10"
              style={{
                transform: `rotate(${deg}deg) translateX(28vw)`,
                animationDelay: `${(i % 5) * -0.04}s`,
              }}
            />
          ))}
        </div>
      )}

      {/* Soft guardrail collision vignette flash */}
      {hud.guardrailFlash > 0.02 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            boxShadow: `inset 0 0 90px rgba(245, 158, 11, ${hud.guardrailFlash * 0.55})`,
          }}
        />
      )}

      {/* Top-edge Storm Distance Warning Bar (during active run) */}
      {hud.started && !hud.stormCaught && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 z-30 h-[3px] bg-white/10"
        >
          <div
            className="h-full transition-transform duration-100 origin-left"
            style={{
              width: '100%',
              transform: `scaleX(${Math.max(0.06, Math.min(1, hud.stormCloseRatio))})`,
              background:
                hud.stormCloseRatio > 0.65
                  ? 'linear-gradient(90deg, #f43f5e, #fb7185, #fb923c)'
                  : hud.stormCloseRatio > 0.3
                    ? 'linear-gradient(90deg, #f59e0b, #fb7185)'
                    : 'linear-gradient(90deg, #14b8a6, #38bdf8)',
              opacity: hud.stormCloseRatio > 0.12 ? 0.95 : 0.45,
            }}
          />
        </div>
      )}

      {/* Subtle Storm Closing Edge Vignette */}
      {hud.started && hud.stormCloseRatio > 0.32 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            boxShadow: `inset 0 0 ${Math.round(70 + hud.stormCloseRatio * 90)}px rgba(244, 63, 94, ${((hud.stormCloseRatio - 0.32) / 0.68) * 0.42})`,
          }}
        />
      )}

      {/* Checkpoint Safe-Zone Flash */}
      {hud.checkpointFlash > 0.02 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            boxShadow: `inset 0 0 130px rgba(45, 212, 191, ${hud.checkpointFlash * 0.58})`,
            background: `radial-gradient(circle at 50% 45%, rgba(45, 212, 191, ${hud.checkpointFlash * 0.14}), transparent 68%)`,
          }}
        />
      )}

      {/* Boost Pad Flash */}
      {hud.boostPadFlash > 0.02 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            boxShadow: `inset 0 0 95px rgba(56, 189, 248, ${hud.boostPadFlash * 0.48})`,
          }}
        />
      )}

      {/* SINGLE FLOATING TOP BAR HUD (Only UI on screen during gameplay) */}
      {hud.started && (
        <header
          style={{
            paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
            paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
            paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
          }}
          className="pointer-events-none fixed top-0 inset-x-0 z-30 flex justify-center"
        >
          <div className="pointer-events-auto flex w-full max-w-[1060px] flex-nowrap items-center justify-between gap-1.5 sm:gap-4 rounded-2xl border border-white/15 bg-[#090b10]/85 px-2 py-1.5 sm:px-4 sm:py-2 shadow-[0_10px_30px_rgba(0,0,0,0.45)] overflow-hidden">
            {/* LEFT SECTION: Bold yellow/white Speedometer + slim glowing cyan NITRO bar */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-3.5">
              <div className="flex items-baseline gap-0.5 sm:gap-1 font-display tabular-nums leading-none">
                <span className="text-lg sm:text-3xl font-bold tracking-tight text-amber-400">
                  {hud.speedKmh}
                </span>
                <span className="text-[8px] sm:text-[11px] font-semibold text-white/80 whitespace-nowrap">
                  KM/H
                </span>
              </div>

              <div className="flex flex-col gap-0.5 sm:gap-1 w-11 sm:w-28">
                <div className="flex items-center justify-between font-display text-[8px] sm:text-[10px] font-semibold leading-none tracking-wider">
                  <span className="text-cyan-300">NITRO</span>
                  <span className="hidden min-[420px]:inline text-white/70 tabular-nums">{hud.nitro}%</span>
                </div>
                <div className="h-1.5 sm:h-2 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full transition-[width] duration-75"
                    style={{
                      width: `${hud.nitro}%`,
                      boxShadow: hud.nitroActive
                        ? '0 0 10px rgba(34, 211, 238, 0.9)'
                        : '0 0 6px rgba(6, 182, 212, 0.45)',
                      background: hud.nitroActive
                        ? 'linear-gradient(90deg, #06b6d4, #e0f2fe)'
                        : nitroLow
                          ? '#475569'
                          : 'linear-gradient(90deg, #0284c7, #22d3ee)',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Divider */}
            <div className="hidden md:block h-7 w-px bg-white/12 shrink-0" />

            {/* CENTER SECTION: Distance / checkpoint progress bar with flag icon + zone badge */}
            <div className="hidden sm:flex min-w-0 flex-1 items-center gap-2.5">
              <Flag className="h-3.5 w-3.5 shrink-0 text-teal-300" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-center justify-between gap-2 font-display text-[11px] leading-none tabular-nums">
                  <span className="text-white/90 whitespace-nowrap">
                    {stageProgressM.toLocaleString()}m / {CHECKPOINT_STEP_M.toLocaleString()}m
                  </span>
                  {hud.stormCloseRatio > 0.22 && !hud.stormCaught && (
                    <span
                      className={`whitespace-nowrap ${
                        hud.stormCloseRatio > 0.65 ? 'text-rose-400 font-semibold' : 'text-amber-300'
                      }`}
                    >
                      Storm {hud.stormDistanceM}m
                    </span>
                  )}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full transition-[width] duration-100"
                    style={{
                      width: `${stagePct}%`,
                      background: 'linear-gradient(90deg, #14b8a6, #38bdf8)',
                    }}
                  />
                </div>
              </div>
              <span className="shrink-0 font-display text-[11px] font-semibold tracking-wider text-teal-300 whitespace-nowrap">
                ZONE {stageNumber}
              </span>
            </div>

            {/* Divider */}
            <div className="hidden md:block h-7 w-px bg-white/12 shrink-0" />

            {/* RIGHT SECTION: Trophy Missions & Score badge + 4 compact square icon buttons */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  setMissionsOpen((v) => !v);
                  setSettingsOpen(false);
                }}
                aria-label="Open missions"
                aria-expanded={missionsOpen}
                className={`inline-flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-lg border px-1.5 sm:px-2.5 font-display text-[10px] sm:text-[11px] font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  missionsOpen
                    ? 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-white/15 bg-white/5 text-white/90 hover:bg-white/15 hover:text-white'
                }`}
              >
                <Trophy
                  className={`h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 ${missionsOpen ? 'text-slate-950' : 'text-amber-400'}`}
                />
                <span>
                  {completedMissionIds.length}/{MISSIONS.length}
                </span>
                <span aria-hidden="true" className={`hidden min-[440px]:inline ${missionsOpen ? 'text-slate-950/40' : 'text-white/30'}`}>
                  |
                </span>
                <span className="hidden sm:inline">{scorePts.toLocaleString()} PTS</span>
                <span className="hidden min-[440px]:inline sm:hidden">{scorePts}</span>
              </button>

              <button
                type="button"
                onClick={handleMuteToggle}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                title={muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white/85 hover:bg-white/15 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
              </button>

              <button
                type="button"
                onClick={handleToggleEditLayout}
                aria-label="Edit touch controls layout"
                aria-pressed={editLayoutMode}
                title="Edit touch controls layout"
                className={`flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  editLayoutMode
                    ? 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-white/15 bg-white/5 text-white/85 hover:bg-white/15 hover:text-white'
                }`}
              >
                <Move className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSettingsOpen((v) => !v);
                  setMissionsOpen(false);
                }}
                aria-label="Open settings"
                aria-expanded={settingsOpen}
                title="Settings"
                className={`flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  settingsOpen
                    ? 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-white/15 bg-white/5 text-white/85 hover:bg-white/15 hover:text-white'
                }`}
              >
                <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>

              <button
                type="button"
                onClick={handleTogglePause}
                aria-label={paused ? 'Resume race' : 'Pause race'}
                aria-pressed={paused}
                title={paused ? 'Resume' : 'Pause'}
                className={`flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  paused
                    ? 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-white/15 bg-white/5 text-white/85 hover:bg-white/15 hover:text-white'
                }`}
              >
                {paused ? <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-current" /> : <Pause className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Standalone Missions Popup (opened from Top Bar Trophy badge) */}
      <MissionsPanel
        hud={hud}
        open={hud.started && missionsOpen}
        onToggleOpen={() => setMissionsOpen((v) => !v)}
        selectedMissionId={selectedMissionId}
        onSelectMission={setSelectedMissionId}
        completedIds={completedMissionIds}
        hideTrigger
      />

      {/* Collapsible Settings Panel */}
      <SettingsPanel
        open={hud.started && settingsOpen}
        onClose={() => setSettingsOpen(false)}
        masterVolume={masterVolume}
        onChangeVolume={handleChangeVolume}
        sfxVolume={sfxVolume}
        onChangeSfxVolume={handleChangeSfxVolume}
        musicVolume={musicVolume}
        onChangeMusicVolume={handleChangeMusicVolume}
        musicSource={musicSource}
        onChangeMusicSource={handleChangeMusicSource}
        customMusicName={customMusicName}
        musicError={musicError}
        onImportMusic={handleImportMusic}
        onClearCustomMusic={handleClearCustomMusic}
        controlMode={controlMode}
        onChangeControlMode={handleChangeControlMode}
        graphicsQuality={graphicsQuality}
        onChangeGraphicsQuality={handleChangeGraphicsQuality}
        editLayoutMode={editLayoutMode}
        onToggleEditLayout={handleToggleEditLayout}
        onResetHudLayout={handleResetHudLayout}
      />

      {/* Mission Completion Toast */}
      {missionToast && (
        <div
          role="status"
          style={{ top: 'calc(4.6rem + env(safe-area-inset-top))' }}
          className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-40 flex max-w-[92vw] items-center gap-2 rounded-lg border border-emerald-400/50 bg-[#081c12]/92 px-3.5 py-1.5 text-xs text-emerald-200 shadow-xl whitespace-nowrap"
        >
          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-slate-950">
            <Check className="h-2.5 w-2.5 stroke-[3]" />
          </span>
          <span className="font-display font-semibold text-white">
            Mission Complete
          </span>
          <span aria-hidden="true" className="text-emerald-400/50">·</span>
          <span className="truncate">{missionToast}</span>
        </div>
      )}

      {/* Ephemeral Escape Event Callout (Checkpoint / Near Miss / Boost Pad / Impact) */}
      {hud.started && !hud.stormCaught && !paused && hud.lastEventLabel && (
        <div
          key={hud.lastEventSeq}
          role="status"
          style={{ top: 'calc(3.8rem + env(safe-area-inset-top))' }}
          className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 max-w-[92vw] truncate rounded-lg border border-white/15 bg-[#090b10]/82 px-3 py-1 font-display text-[11px] sm:text-xs font-semibold tracking-wide text-white shadow-lg whitespace-nowrap"
        >
          {hud.lastEventLabel}
        </div>
      )}

      {/* Pause Overlay */}
      {hud.started && paused && !hud.stormCaught && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#090b10]/60 p-4">
          <div className="flex w-full max-w-xs max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto flex-col items-center rounded-xl border border-white/15 bg-[#090b10]/94 px-6 py-5 sm:py-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold tracking-wider text-white">
              Paused
            </h2>
            <p className="mt-1 text-xs text-white/60">
              Press C during play to switch camera view
            </p>
            <div className="mt-5 flex w-full flex-col gap-2">
              <button
                type="button"
                onClick={handleTogglePause}
                className="font-display inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-6 py-2.5 text-sm font-semibold tracking-wider text-slate-950 hover:bg-amber-400 active:scale-[0.98] transition-all"
              >
                <Play className="h-4 w-4 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="font-display inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-6 py-2 text-xs font-semibold tracking-wider text-white/85 hover:bg-white/15 hover:text-white transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restart Run
              </button>
              <button
                type="button"
                onClick={handleBackToLobby}
                className="font-display inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-6 py-2 text-xs font-semibold tracking-wider text-white/85 hover:bg-white/15 hover:text-white transition-colors"
              >
                <Home className="h-3.5 w-3.5" />
                Back to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Storm Caught Summary Overlay */}
      {hud.started && hud.stormCaught && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#090b10]/65 p-4">
          <div className="flex w-full max-w-sm max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto flex-col items-center rounded-xl border border-rose-500/40 bg-[#0d0a12]/95 px-6 py-5 sm:py-6 text-center shadow-2xl">
            <div className="font-display text-xs font-semibold tracking-[0.2em] text-rose-400">
              Horizon Storm
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-wide text-white">
              Overtaken
            </h2>
            <div className="mt-4 grid w-full grid-cols-2 gap-x-4 gap-y-2 border-y border-white/10 py-3 text-left font-display text-xs tabular-nums">
              <div>
                <div className="text-white/50">Distance</div>
                <div className="text-sm font-semibold text-white">
                  {hud.distanceM.toLocaleString()} m
                </div>
              </div>
              <div>
                <div className="text-white/50">Peak Speed</div>
                <div className="text-sm font-semibold text-white">
                  {hud.bestSpeedKmh} km/h
                </div>
              </div>
              <div>
                <div className="text-white/50">Checkpoints</div>
                <div className="text-sm font-semibold text-teal-300">
                  {hud.checkpointsCleared}
                </div>
              </div>
              <div>
                <div className="text-white/50">Near Misses</div>
                <div className="text-sm font-semibold text-amber-300">
                  {hud.nearMissCount}
                </div>
              </div>
            </div>
            <div className="mt-5 flex w-full flex-col gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="font-display inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-7 py-2.5 text-sm font-semibold tracking-wider text-slate-950 hover:bg-amber-400 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <RotateCcw className="h-4 w-4" />
                Play Again
              </button>
              <button
                type="button"
                onClick={handleBackToLobby}
                className="font-display inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-6 py-2 text-xs font-semibold tracking-wider text-white/85 hover:bg-white/15 hover:text-white transition-colors"
              >
                <Home className="h-3.5 w-3.5" />
                Back to Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cinematic Launch Title Overlay (frameless over live 3D showcase) */}
      {!hud.started && (
        <>
          <div
            style={{
              top: 'max(2.25rem, calc(env(safe-area-inset-top) + 1.5rem))',
              paddingLeft: 'max(1rem, env(safe-area-inset-left))',
              paddingRight: 'max(1rem, env(safe-area-inset-right))',
            }}
            className="pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center text-center"
          >
            <h1 className="font-display text-3xl sm:text-6xl font-bold tracking-[0.14em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)]">
              APEX STRAIGHT
            </h1>
            <p className="mt-1 sm:mt-1.5 font-display text-[10px] sm:text-sm font-medium tracking-[0.28em] text-amber-300/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              OUTRUN THE HORIZON
            </p>
          </div>

          <div
            style={{ bottom: 'calc(7.5rem + env(safe-area-inset-bottom))' }}
            className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-30"
          >
            <GaragePanel
              open={garageOpen}
              onClose={() => setGarageOpen(false)}
              selectedVehicleId={selectedVehicleId}
              customCarName={hud.customCarName}
              onSelectVehicle={handleSelectVehicle}
              onOpenCarUpload={() => carFileInputRef.current?.click()}
              onClearCustomCar={() => engineRef.current?.clearCustomCarGLB()}
            />
          </div>

          <div
            style={{
              bottom: 'max(1.25rem, calc(env(safe-area-inset-bottom) + 1rem))',
              paddingLeft: 'max(1rem, env(safe-area-inset-left))',
              paddingRight: 'max(1rem, env(safe-area-inset-right))',
            }}
            className="pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center text-center"
          >
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={handleStart}
                className="font-display inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-8 sm:px-10 py-2.5 sm:py-3 text-sm font-bold tracking-[0.2em] text-slate-950 shadow-[0_8px_28px_rgba(245,158,11,0.35)] hover:bg-amber-400 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                PLAY
              </button>
              <button
                type="button"
                onClick={() => setGarageOpen((v) => !v)}
                className={`font-display inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 sm:px-4 py-2.5 sm:py-3 text-xs font-semibold tracking-wider transition-colors whitespace-nowrap ${
                  garageOpen
                    ? 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-white/20 bg-[#090b10]/78 text-white/90 hover:bg-[#141923] hover:text-white'
                }`}
              >
                <Car className="h-4 w-4" />
                Garage
              </button>
              <button
                type="button"
                onClick={handleShare}
                aria-label="Share game"
                className={`font-display inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 sm:px-4 py-2.5 sm:py-3 text-xs font-semibold tracking-wider transition-colors whitespace-nowrap ${
                  shareCopied
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/20 bg-[#090b10]/78 text-white/90 hover:bg-[#141923] hover:text-white'
                }`}
              >
                {shareCopied ? (
                  <>
                    <Check className="h-4 w-4" />
                    Copied
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4" />
                    Share
                  </>
                )}
              </button>
              <PWAInstallButton variant="lobby" />
            </div>
            <p className="mt-2.5 hidden sm:block text-xs text-white/75 tracking-wide drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              W/S or Arrows to drive · A/D to steer · Shift for Nitro · Space to drift · H horn · C camera
            </p>
          </div>
        </>
      )}

      {/* Draggable & Adjustable On-Screen Vehicle Controls */}
      <TouchControlsOverlay
        visible={hud.started && controlMode === 'touch'}
        editMode={editLayoutMode}
        layout={touchLayout}
        onChangeLayout={handleChangeTouchLayout}
        onResetLayout={handleResetHudLayout}
        onExitEditMode={() => setEditLayoutMode(false)}
        onTouchInput={handleTouchInput}
      />
    </div>
  );
}
