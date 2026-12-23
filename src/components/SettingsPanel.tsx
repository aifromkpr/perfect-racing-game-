import { useRef } from 'react';
import { Move, Music, RotateCcw, Upload, X } from 'lucide-react';
import { ControlMode, GraphicsQuality, MusicSource } from '../game/types';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  masterVolume: number;
  onChangeVolume: (volume: number) => void;
  sfxVolume: number;
  onChangeSfxVolume: (volume: number) => void;
  musicVolume: number;
  onChangeMusicVolume: (volume: number) => void;
  musicSource: MusicSource;
  onChangeMusicSource: (source: MusicSource) => void;
  customMusicName: string | null;
  musicError: string | null;
  onImportMusic: (file: File) => void;
  onClearCustomMusic: () => void;
  controlMode: ControlMode;
  onChangeControlMode: (mode: ControlMode) => void;
  graphicsQuality: GraphicsQuality;
  onChangeGraphicsQuality: (quality: GraphicsQuality) => void;
  editLayoutMode: boolean;
  onToggleEditLayout: () => void;
  onResetHudLayout: () => void;
}

export function SettingsPanel({
  open,
  onClose,
  masterVolume,
  onChangeVolume,
  sfxVolume,
  onChangeSfxVolume,
  musicVolume,
  onChangeMusicVolume,
  musicSource,
  onChangeMusicSource,
  customMusicName,
  musicError,
  onImportMusic,
  onClearCustomMusic,
  controlMode,
  onChangeControlMode,
  graphicsQuality,
  onChangeGraphicsQuality,
  editLayoutMode,
  onToggleEditLayout,
  onResetHudLayout,
}: SettingsPanelProps) {
  const musicInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleMusicFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onImportMusic(file);
  };

  return (
    <div
      role="dialog"
      aria-label="Settings"
      style={{
        top: 'calc(3.85rem + env(safe-area-inset-top))',
        right: 'max(0.75rem, env(safe-area-inset-right))',
      }}
      className="pointer-events-auto fixed z-40 w-[min(19rem,calc(100vw-1.5rem-env(safe-area-inset-left)-env(safe-area-inset-right)))] max-h-[calc(100dvh-4.75rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain touch-pan-y rounded-xl border border-white/15 bg-[#090b10]/94 p-4 text-xs text-white shadow-2xl"
    >
      <div className="mb-3.5 flex items-center justify-between border-b border-white/10 pb-2.5">
        <span className="font-display text-sm font-semibold tracking-wide text-white">
          Settings
        </span>
        <button
          type="button"
          aria-label="Close settings"
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded text-white/60 hover:bg-white/10 hover:text-white transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex flex-col gap-3.5">
        {/* Audio Section */}
        <div className="flex flex-col gap-2.5">
          {/* Master Audio */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-white/80">
              <span>Master Audio</span>
              <span className="font-display tabular-nums text-white">
                {Math.round(masterVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={masterVolume}
              onChange={(e) => onChangeVolume(Number(e.target.value))}
              aria-label="Master Audio volume"
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* Engine Sound / SFX */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-white/80">
              <span>Engine Sound / SFX</span>
              <span className="font-display tabular-nums text-white">
                {Math.round(sfxVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={sfxVolume}
              onChange={(e) => onChangeSfxVolume(Number(e.target.value))}
              aria-label="Engine Sound and SFX volume"
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* Music Volume */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-white/80">
              <span>Music Volume</span>
              <span className="font-display tabular-nums text-white">
                {Math.round(musicVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={musicVolume}
              onChange={(e) => onChangeMusicVolume(Number(e.target.value))}
              aria-label="Music volume"
              className="w-full accent-teal-400 cursor-pointer"
            />
          </div>

          {/* Music Source selector */}
          <div className="flex flex-col gap-1.5 pt-0.5">
            <span className="inline-flex items-center gap-1.5 text-white/80">
              <Music className="h-3 w-3 text-teal-300" />
              Music Source
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-white/5 p-1">
              {(
                [
                  { id: 'default', label: 'Synthwave' },
                  { id: 'custom', label: 'Custom' },
                  { id: 'off', label: 'Off' },
                ] as { id: MusicSource; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeMusicSource(opt.id)}
                  className={`rounded-md py-1.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                    musicSource === opt.id
                      ? 'bg-teal-400 text-slate-950 font-semibold'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <input
              ref={musicInputRef}
              type="file"
              accept="audio/mpeg,audio/wav,audio/ogg,audio/*,.mp3,.wav"
              className="hidden"
              onChange={handleMusicFileChange}
            />

            <button
              type="button"
              onClick={() => musicInputRef.current?.click()}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 py-1.5 text-[11px] font-medium text-white/90 hover:bg-white/15 transition-colors whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Music (.mp3 / .wav)
            </button>

            {customMusicName && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-teal-400/25 bg-teal-500/10 px-2 py-1 text-[10px] text-teal-200">
                <span className="truncate">{customMusicName}</span>
                <button
                  type="button"
                  onClick={onClearCustomMusic}
                  className="shrink-0 text-white/60 hover:text-white"
                  aria-label="Remove custom music"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {musicError && (
              <p className="text-[10px] text-rose-300 leading-snug">{musicError}</p>
            )}
          </div>
        </div>

        {/* Control Mode */}
        <div className="flex flex-col gap-1.5 border-t border-white/10 pt-3">
          <span className="text-white/80">Control Mode</span>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/5 p-1">
            <button
              type="button"
              onClick={() => onChangeControlMode('keyboard')}
              className={`rounded-md py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                controlMode === 'keyboard'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              Keyboard
            </button>
            <button
              type="button"
              onClick={() => onChangeControlMode('touch')}
              className={`rounded-md py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                controlMode === 'touch'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-white/70 hover:text-white'
              }`}
            >
              Touch Buttons
            </button>
          </div>
        </div>

        {/* Graphics Quality */}
        <div className="flex flex-col gap-1.5">
          <span className="text-white/80">Graphics Quality</span>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-white/5 p-1">
            {(['low', 'medium', 'high'] as GraphicsQuality[]).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => onChangeGraphicsQuality(level)}
                className={`rounded-md py-1.5 text-[11px] font-medium capitalize transition-colors whitespace-nowrap ${
                  graphicsQuality === level
                    ? 'bg-white text-slate-950'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </div>

        {/* Touch HUD Layout Controls */}
        <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={onToggleEditLayout}
            className={`inline-flex w-full items-center justify-center gap-2 rounded-lg border py-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
              editLayoutMode
                ? 'border-amber-400 bg-amber-500 text-slate-950'
                : 'border-white/15 bg-white/5 text-white hover:bg-white/15'
            }`}
          >
            <Move className="h-3.5 w-3.5" />
            {editLayoutMode ? 'Finish Editing Layout' : 'Edit Layout'}
          </button>

          <button
            type="button"
            onClick={onResetHudLayout}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 py-1.5 text-[11px] font-medium text-white/75 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" />
            Reset HUD Layout
          </button>

          <PWAInstallButton variant="settings" />
        </div>
      </div>
    </div>
  );
}
