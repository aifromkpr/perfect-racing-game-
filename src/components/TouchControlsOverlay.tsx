import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Flame,
  Gauge,
  Megaphone,
  Octagon,
  RotateCcw,
  Check,
} from 'lucide-react';
import { InputState, TouchButtonId, TouchHudLayout } from '../game/types';

export const DEFAULT_TOUCH_LAYOUT: TouchHudLayout = {
  left: { xPct: 10, yPct: 78, size: 1, opacity: 0.85 },
  right: { xPct: 21, yPct: 78, size: 1, opacity: 0.85 },
  horn: { xPct: 10, yPct: 60, size: 0.86, opacity: 0.8 },
  handbrake: { xPct: 72, yPct: 82, size: 0.92, opacity: 0.82 },
  nitro: { xPct: 82, yPct: 62, size: 0.96, opacity: 0.9 },
  brake: { xPct: 81, yPct: 82, size: 1, opacity: 0.88 },
  gas: { xPct: 91, yPct: 74, size: 1.15, opacity: 0.92 },
};

const PORTRAIT_DEFAULT_POS: Record<TouchButtonId, { xPct: number; yPct: number }> = {
  left: { xPct: 13, yPct: 85 },
  right: { xPct: 31, yPct: 85 },
  horn: { xPct: 13, yPct: 71 },
  handbrake: { xPct: 66, yPct: 72 },
  nitro: { xPct: 86, yPct: 70 },
  brake: { xPct: 66, yPct: 85 },
  gas: { xPct: 86, yPct: 85 },
};

const COMPACT_LANDSCAPE_POS: Record<TouchButtonId, { xPct: number; yPct: number }> = {
  left: { xPct: 9, yPct: 79 },
  right: { xPct: 21, yPct: 79 },
  horn: { xPct: 9, yPct: 58 },
  handbrake: { xPct: 67, yPct: 81 },
  nitro: { xPct: 80, yPct: 58 },
  brake: { xPct: 79, yPct: 81 },
  gas: { xPct: 91, yPct: 74 },
};

function isNearDefault(id: TouchButtonId, xPct: number, yPct: number): boolean {
  const def = DEFAULT_TOUCH_LAYOUT[id];
  return Math.abs(xPct - def.xPct) < 0.25 && Math.abs(yPct - def.yPct) < 0.25;
}

interface ButtonMeta {
  id: TouchButtonId;
  inputKey: keyof InputState;
  label: string;
  baseWidth: number;
  baseHeight: number;
  accentClass: string;
  icon: 'left' | 'right' | 'gas' | 'brake' | 'nitro' | 'handbrake' | 'horn';
}

const BUTTON_DEFS: ButtonMeta[] = [
  {
    id: 'left',
    inputKey: 'left',
    label: 'Left',
    baseWidth: 68,
    baseHeight: 68,
    accentClass: 'border-white/25 bg-[#090b10]/80 text-white active:bg-white/25',
    icon: 'left',
  },
  {
    id: 'right',
    inputKey: 'right',
    label: 'Right',
    baseWidth: 68,
    baseHeight: 68,
    accentClass: 'border-white/25 bg-[#090b10]/80 text-white active:bg-white/25',
    icon: 'right',
  },
  {
    id: 'horn',
    inputKey: 'horn',
    label: 'Horn',
    baseWidth: 58,
    baseHeight: 50,
    accentClass: 'border-teal-400/45 bg-[#071a1d]/82 text-teal-200 active:bg-teal-500/40',
    icon: 'horn',
  },
  {
    id: 'handbrake',
    inputKey: 'handbrake',
    label: 'Drift',
    baseWidth: 68,
    baseHeight: 54,
    accentClass: 'border-amber-400/45 bg-[#201606]/80 text-amber-200 active:bg-amber-500/40',
    icon: 'handbrake',
  },
  {
    id: 'nitro',
    inputKey: 'nitro',
    label: 'Nitro',
    baseWidth: 70,
    baseHeight: 60,
    accentClass: 'border-sky-400/55 bg-[#061826]/85 text-sky-200 active:bg-sky-500/45',
    icon: 'nitro',
  },
  {
    id: 'brake',
    inputKey: 'backward',
    label: 'Brake',
    baseWidth: 70,
    baseHeight: 62,
    accentClass: 'border-red-400/50 bg-[#23090b]/85 text-red-200 active:bg-red-500/45',
    icon: 'brake',
  },
  {
    id: 'gas',
    inputKey: 'forward',
    label: 'Gas',
    baseWidth: 78,
    baseHeight: 92,
    accentClass: 'border-amber-400/75 bg-amber-500/85 text-slate-950 active:bg-amber-400',
    icon: 'gas',
  },
];

function renderButtonIcon(icon: ButtonMeta['icon']) {
  switch (icon) {
    case 'left':
      return <ChevronLeft className="h-6 w-6" />;
    case 'right':
      return <ChevronRight className="h-6 w-6" />;
    case 'gas':
      return <Gauge className="h-5 w-5" />;
    case 'brake':
      return <Octagon className="h-4 w-4" />;
    case 'nitro':
      return <Flame className="h-4 w-4" />;
    case 'horn':
      return <Megaphone className="h-4 w-4" />;
    case 'handbrake':
      return <span className="font-display text-xs font-bold">P</span>;
  }
}

interface TouchControlsOverlayProps {
  visible: boolean;
  editMode: boolean;
  layout: TouchHudLayout;
  onChangeLayout: (next: TouchHudLayout) => void;
  onResetLayout: () => void;
  onExitEditMode: () => void;
  onTouchInput: (key: keyof InputState, active: boolean) => void;
}

export function TouchControlsOverlay({
  visible,
  editMode,
  layout,
  onChangeLayout,
  onResetLayout,
  onExitEditMode,
  onTouchInput,
}: TouchControlsOverlayProps) {
  const [selectedId, setSelectedId] = useState<TouchButtonId>('gas');
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const boundsRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    id: TouchButtonId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  useEffect(() => {
    const handleResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  if (!visible && !editMode) return null;

  const isPortraitNarrow = viewport.w <= 640 && viewport.h >= viewport.w;
  const isCompactLandscape = viewport.h < 520 && viewport.w > viewport.h;

  const responsiveScale = isCompactLandscape
    ? Math.min(0.88, Math.max(0.68, viewport.h / 500))
    : viewport.w <= 768
      ? Math.min(0.95, Math.max(0.68, viewport.w / 520))
      : 1;

  const getEffectivePos = (id: TouchButtonId) => {
    const item = layout[id];
    if (isNearDefault(id, item.xPct, item.yPct)) {
      if (isPortraitNarrow) return PORTRAIT_DEFAULT_POS[id];
      if (isCompactLandscape) return COMPACT_LANDSCAPE_POS[id];
    }
    return { xPct: item.xPct, yPct: item.yPct };
  };

  const selectedLayout = layout[selectedId];
  const selectedDef = BUTTON_DEFS.find((d) => d.id === selectedId) ?? BUTTON_DEFS[0];

  const handleDragStart = (e: React.PointerEvent<HTMLButtonElement>, def: ButtonMeta) => {
    if (!editMode) {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      onTouchInput(def.inputKey, true);
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    setSelectedId(def.id);
    const rect = boundsRef.current?.getBoundingClientRect();
    const originX = rect?.left ?? 0;
    const originY = rect?.top ?? 0;
    const w = rect?.width || window.innerWidth || 1;
    const h = rect?.height || window.innerHeight || 1;
    const pos = getEffectivePos(def.id);
    const btnX = originX + (pos.xPct / 100) * w;
    const btnY = originY + (pos.yPct / 100) * h;

    dragStateRef.current = {
      id: def.id,
      pointerId: e.pointerId,
      offsetX: e.clientX - btnX,
      offsetY: e.clientY - btnY,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLButtonElement>, def: ButtonMeta) => {
    if (!editMode) return;
    const drag = dragStateRef.current;
    if (!drag || drag.id !== def.id || drag.pointerId !== e.pointerId) return;

    const rect = boundsRef.current?.getBoundingClientRect();
    const originX = rect?.left ?? 0;
    const originY = rect?.top ?? 0;
    const w = rect?.width || window.innerWidth || 1;
    const h = rect?.height || window.innerHeight || 1;
    const nextX = ((e.clientX - drag.offsetX - originX) / w) * 100;
    const nextY = ((e.clientY - drag.offsetY - originY) / h) * 100;
    const clampedX = Math.max(5, Math.min(95, nextX));
    const clampedY = Math.max(10, Math.min(92, nextY));

    onChangeLayout({
      ...layout,
      [def.id]: {
        ...layout[def.id],
        xPct: Math.round(clampedX * 10) / 10,
        yPct: Math.round(clampedY * 10) / 10,
      },
    });
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLButtonElement>, def: ButtonMeta) => {
    if (!editMode) {
      onTouchInput(def.inputKey, false);
      return;
    }
    if (dragStateRef.current?.id === def.id) {
      dragStateRef.current = null;
    }
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const updateSelectedProp = (patch: Partial<{ size: number; opacity: number }>) => {
    onChangeLayout({
      ...layout,
      [selectedId]: {
        ...layout[selectedId],
        ...patch,
      },
    });
  };

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-25 ${
        editMode ? 'pointer-events-auto bg-black/35' : ''
      }`}
    >
      {/* Compact Edit Layout adjustment bar */}
      {editMode && (
        <div
          style={{ top: 'calc(4rem + env(safe-area-inset-top))' }}
          className="pointer-events-auto fixed left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center justify-center gap-2 sm:gap-3 rounded-lg border border-amber-400/45 bg-[#090b10]/92 px-3 sm:px-4 py-2 sm:py-2.5 text-[11px] sm:text-xs text-white max-w-[calc(100vw-1.5rem-env(safe-area-inset-left)-env(safe-area-inset-right))]"
        >
          <div className="flex items-center gap-2 pr-1">
            <span className="font-display font-semibold text-amber-300 whitespace-nowrap">
              Edit Layout
            </span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span className="text-white/80 whitespace-nowrap">
              {selectedDef.label}
            </span>
          </div>

          <label className="flex items-center gap-1.5 sm:gap-2 text-white/80">
            <span>Size</span>
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.05}
              value={selectedLayout.size}
              onChange={(e) => updateSelectedProp({ size: Number(e.target.value) })}
              className="w-16 sm:w-20 accent-amber-400"
            />
            <span className="font-display tabular-nums w-8 text-right">
              {Math.round(selectedLayout.size * 100)}%
            </span>
          </label>

          <label className="flex items-center gap-1.5 sm:gap-2 text-white/80">
            <span>Opacity</span>
            <input
              type="range"
              min={0.3}
              max={1}
              step={0.05}
              value={selectedLayout.opacity}
              onChange={(e) => updateSelectedProp({ opacity: Number(e.target.value) })}
              className="w-16 sm:w-20 accent-amber-400"
            />
            <span className="font-display tabular-nums w-8 text-right">
              {Math.round(selectedLayout.opacity * 100)}%
            </span>
          </label>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onResetLayout}
              className="inline-flex items-center gap-1 rounded border border-white/20 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-white/85 hover:bg-white/15 whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={onExitEditMode}
              className="inline-flex items-center gap-1 rounded bg-amber-500 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
            >
              <Check className="h-3 w-3" />
              Done
            </button>
          </div>
        </div>
      )}

      {/* Safe-area-inset bounding container for Draggable Vehicle Control Buttons */}
      <div
        ref={boundsRef}
        className="pointer-events-none fixed"
        style={{
          top: 'env(safe-area-inset-top)',
          right: 'env(safe-area-inset-right)',
          bottom: 'env(safe-area-inset-bottom)',
          left: 'env(safe-area-inset-left)',
        }}
      >
        {BUTTON_DEFS.map((def) => {
          const item = layout[def.id];
          const pos = getEffectivePos(def.id);
          const isSelected = editMode && selectedId === def.id;
          const totalScale = item.size * responsiveScale;
          return (
            <button
              key={def.id}
              type="button"
              aria-label={def.label}
              onPointerDown={(e) => handleDragStart(e, def)}
              onPointerMove={(e) => handleDragMove(e, def)}
              onPointerUp={(e) => handleDragEnd(e, def)}
              onPointerCancel={(e) => handleDragEnd(e, def)}
              className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 touch-none flex flex-col items-center justify-center gap-0.5 rounded-xl border font-display font-semibold select-none transition-colors ${
                def.accentClass
              } ${
                editMode
                  ? isSelected
                    ? 'ring-2 ring-amber-400 cursor-grabbing'
                    : 'ring-1 ring-white/40 cursor-grab'
                  : ''
              }`}
              style={{
                left: `${pos.xPct}%`,
                top: `${pos.yPct}%`,
                width: `${Math.round(def.baseWidth * totalScale)}px`,
                height: `${Math.round(def.baseHeight * totalScale)}px`,
                opacity: item.opacity,
              }}
            >
              {renderButtonIcon(def.icon)}
              {def.icon !== 'left' && def.icon !== 'right' && (
                <span className="text-[9px] sm:text-[10px] tracking-wide leading-none">
                  {def.label}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
