import { Check, Upload, X } from 'lucide-react';
import { VEHICLE_SPECS, VehicleId } from '../game/types';

interface GaragePanelProps {
  open: boolean;
  onClose: () => void;
  selectedVehicleId: VehicleId;
  customCarName: string | null;
  onSelectVehicle: (id: VehicleId) => void;
  onOpenCarUpload: () => void;
  onClearCustomCar: () => void;
}

export function GaragePanel({
  open,
  onClose,
  selectedVehicleId,
  customCarName,
  onSelectVehicle,
  onOpenCarUpload,
  onClearCustomCar,
}: GaragePanelProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Garage vehicle selector"
      className="pointer-events-auto mb-2 w-[min(640px,calc(100vw-1.5rem-env(safe-area-inset-left)-env(safe-area-inset-right)))] max-h-[calc(100dvh-10.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain touch-pan-y rounded-xl border border-white/15 bg-[#090b10]/94 p-3.5 text-xs text-white shadow-2xl"
    >
      <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
        <div className="flex items-center gap-2">
          <span className="font-display text-sm font-semibold tracking-wide text-white">
            Garage
          </span>
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="text-[11px] text-white/60">
            Select vehicle or upload custom .glb
          </span>
        </div>
        <button
          type="button"
          aria-label="Close garage"
          onClick={onClose}
          className="flex h-6 w-6 items-center justify-center rounded text-white/60 hover:bg-white/10 hover:text-white transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {VEHICLE_SPECS.map((spec) => {
          const active = !customCarName && selectedVehicleId === spec.id;
          return (
            <button
              key={spec.id}
              type="button"
              onClick={() => onSelectVehicle(spec.id)}
              className={`group flex flex-col items-start gap-1.5 rounded-lg border p-2.5 text-left transition-colors ${
                active
                  ? 'border-amber-400 bg-white/10'
                  : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.07]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-1">
                <span
                  className="h-2.5 w-6 rounded-full"
                  style={{
                    background: `linear-gradient(90deg, ${spec.defaultPaintHex}, ${spec.nitroOuterHex})`,
                  }}
                />
                {active && (
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-slate-950">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                )}
              </div>

              <div className="font-display text-xs font-semibold text-white">
                {spec.name}
              </div>
              <div className="text-[10px] text-white/60 leading-none">
                {spec.subtitle}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/55">
                <span
                  className="inline-block h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: spec.nitroOuterHex }}
                />
                <span>Nitro</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
        <span className="text-[11px] text-white/60 truncate pr-2">
          {customCarName ? `Custom: ${customCarName}` : 'Metallic clearcoat finish · Live swap'}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {customCarName && (
            <button
              type="button"
              onClick={onClearCustomCar}
              className="rounded border border-white/15 px-2.5 py-1 text-[11px] font-medium text-white/75 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
            >
              Use Default
            </button>
          )}
          <button
            type="button"
            onClick={onOpenCarUpload}
            className="inline-flex items-center gap-1.5 rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-white/90 hover:bg-white/15 transition-colors whitespace-nowrap"
          >
            <Upload className="h-3 w-3" />
            Load car.glb
          </button>
        </div>
      </div>
    </div>
  );
}
