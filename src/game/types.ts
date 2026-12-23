export type TimeOfDay = 'dusk' | 'day' | 'night';

export type CameraMode = 'chase' | 'low' | 'hood';

export interface CarPaintOption {
  id: string;
  label: string;
  hex: string;
  accentHex: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
}

export const CAR_PAINTS: CarPaintOption[] = [
  {
    id: 'obsidian',
    label: 'Tungsten',
    hex: '#d2d8e0',
    accentHex: '#f59e0b',
    metalness: 0.88,
    roughness: 0.2,
    clearcoat: 1.0,
  },
  {
    id: 'crimson',
    label: 'Corsa Red',
    hex: '#c81e2b',
    accentHex: '#181a1f',
    metalness: 0.65,
    roughness: 0.18,
    clearcoat: 1.0,
  },
  {
    id: 'cobalt',
    label: 'Cobalt',
    hex: '#1c56c8',
    accentHex: '#38bdf8',
    metalness: 0.82,
    roughness: 0.19,
    clearcoat: 1.0,
  },
  {
    id: 'amber',
    label: 'Solar',
    hex: '#e08b10',
    accentHex: '#14171d',
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
  },
  {
    id: 'emerald',
    label: 'British Green',
    hex: '#114d3b',
    accentHex: '#d4af37',
    metalness: 0.78,
    roughness: 0.2,
    clearcoat: 1.0,
  },
];

export const PHYSICS_CONFIG = {
  maxSpeedKmh: 300,
  nitroMaxSpeedKmh: 348,
  baseAccel: 26,
  nitroAccelBonus: 24,
  brakeDecel: 48,
  coastDecel: 11,
  handbrakeDecel: 22,
  reverseMaxKmh: 45,
  nitroDrainRate: 34, // % per second
  nitroRegenRate: 13, // % per second
  nitroDriftBonusRegen: 22,
  baseFov: 60,
  maxFov: 85,
  baseCorridorHalfWidth: 7.4,
  carHalfWidth: 1.02,
  carLength: 4.5,
  wheelRadius: 0.35,
  groundLayer: 1,
} as const;

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type ControlMode = 'keyboard' | 'touch';

export type TouchButtonId =
  | 'left'
  | 'right'
  | 'gas'
  | 'brake'
  | 'nitro'
  | 'handbrake'
  | 'horn';

export type MusicSource = 'default' | 'custom' | 'off';

export interface TouchButtonLayout {
  xPct: number; // viewport % left center (0..100)
  yPct: number; // viewport % top center (0..100)
  size: number; // scale multiplier (0.7..1.5)
  opacity: number; // 0.3..1
}

export type TouchHudLayout = Record<TouchButtonId, TouchButtonLayout>;

export type VehicleId =
  | 'apex_gt'
  | 'interceptor'
  | 'cyber_blade'
  | 'apex_classic';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  subtitle: string;
  nitroOuterHex: string;
  nitroCoreHex: string;
  nitroRibbonHex: string;
  defaultPaintHex: string;
  defaultAccentHex: string;
}

export const VEHICLE_SPECS: VehicleSpec[] = [
  {
    id: 'apex_gt',
    name: 'Apex GT',
    subtitle: 'Supercar',
    nitroOuterHex: '#2596ff',
    nitroCoreHex: '#dff6ff',
    nitroRibbonHex: '#38bdf8',
    defaultPaintHex: '#c81e2b',
    defaultAccentHex: '#181a1f',
  },
  {
    id: 'interceptor',
    name: 'Interceptor',
    subtitle: 'Police Cruiser',
    nitroOuterHex: '#06b6d4',
    nitroCoreHex: '#ecfeff',
    nitroRibbonHex: '#22d3ee',
    defaultPaintHex: '#f1f5f9',
    defaultAccentHex: '#0f172a',
  },
  {
    id: 'cyber_blade',
    name: 'Cyber Blade',
    subtitle: 'Hover Car',
    nitroOuterHex: '#a855f7',
    nitroCoreHex: '#fae8ff',
    nitroRibbonHex: '#e879f9',
    defaultPaintHex: '#334155',
    defaultAccentHex: '#22d3ee',
  },
  {
    id: 'apex_classic',
    name: 'Apex Classic',
    subtitle: 'Muscle Coupe',
    nitroOuterHex: '#f97316',
    nitroCoreHex: '#fff7ed',
    nitroRibbonHex: '#fb923c',
    defaultPaintHex: '#1d4ed8',
    defaultAccentHex: '#f8fafc',
  },
];

export interface HudSnapshot {
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  nitro: number;
  nitroActive: boolean;
  braking: boolean;
  drifting: boolean;
  distanceM: number;
  runTimeSec: number;
  bestSpeedKmh: number;
  best1kTimeSec: number | null;
  started: boolean;
  guardrailFlash: number;
  customCarName: string | null;
  customRoadName: string | null;
  glbError: string | null;
  continuousNitroSec: number;
  cleanDistanceM: number;
  beatPeakSpeed: boolean;
  stormDistanceM: number;
  stormCloseRatio: number;
  stormCaught: boolean;
  nextCheckpointM: number;
  checkpointsCleared: number;
  checkpointFlash: number;
  boostPadFlash: number;
  bonusTimeSec: number;
  nearMissCount: number;
  lastEventLabel: string | null;
  lastEventSeq: number;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  nitro: boolean;
  handbrake: boolean;
  horn?: boolean;
}
