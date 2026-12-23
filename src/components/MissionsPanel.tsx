import { Check, ChevronDown, ChevronUp, Target } from 'lucide-react';
import { HudSnapshot } from '../game/types';

export interface MissionDef {
  id: string;
  title: string;
  description: string;
  target: number;
  unit: string;
}

export const MISSIONS: MissionDef[] = [
  {
    id: 'speed_demon',
    title: 'Speed Demon',
    description: 'Reach 280 km/h',
    target: 280,
    unit: 'km/h',
  },
  {
    id: 'distance_sprint',
    title: 'Distance Sprint',
    description: 'Drive 1,000 m in under 25 seconds',
    target: 1000,
    unit: 'm',
  },
  {
    id: 'nitro_master',
    title: 'Nitro Master',
    description: 'Use full Nitro boost for 5 continuous seconds',
    target: 5,
    unit: 's',
  },
  {
    id: 'clean_run',
    title: 'Clean Run',
    description: 'Drive 1,500 m without hitting the guardrails',
    target: 1500,
    unit: 'm',
  },
  {
    id: 'top_speed',
    title: 'Top Speed',
    description: 'Beat your current peak speed record',
    target: 1,
    unit: '',
  },
];

export function evaluateMissionProgress(
  mission: MissionDef,
  hud: HudSnapshot,
): { value: number; pct: number; done: boolean; label: string } {
  switch (mission.id) {
    case 'speed_demon': {
      const value = hud.speedKmh;
      const done = hud.started && value >= 280;
      return {
        value,
        pct: Math.min(100, (value / 280) * 100),
        done,
        label: `${Math.min(value, 280)} / 280 km/h`,
      };
    }
    case 'distance_sprint': {
      const inTime = hud.runTimeSec <= 25;
      const value = hud.distanceM;
      const done = hud.started && value >= 1000 && inTime;
      return {
        value,
        pct: Math.min(100, (value / 1000) * 100),
        done,
        label: inTime
          ? `${Math.min(value, 1000).toLocaleString()} / 1,000 m`
          : 'Over 25s — Restart to retry',
      };
    }
    case 'nitro_master': {
      const value = Math.min(5, hud.continuousNitroSec);
      const done = hud.started && hud.continuousNitroSec >= 5;
      return {
        value,
        pct: Math.min(100, (value / 5) * 100),
        done,
        label: `${value.toFixed(1)} / 5.0 s`,
      };
    }
    case 'clean_run': {
      const value = Math.min(1500, hud.cleanDistanceM);
      const done = hud.started && hud.cleanDistanceM >= 1500;
      return {
        value,
        pct: Math.min(100, (value / 1500) * 100),
        done,
        label: `${value.toLocaleString()} / 1,500 m`,
      };
    }
    case 'top_speed': {
      const done = hud.started && hud.beatPeakSpeed;
      return {
        value: done ? 1 : 0,
        pct: done ? 100 : Math.min(99, hud.bestSpeedKmh > 0 ? (hud.speedKmh / hud.bestSpeedKmh) * 100 : 0),
        done,
        label:
          hud.bestSpeedKmh > 0
            ? `Record: ${hud.bestSpeedKmh} km/h`
            : 'Set a peak speed',
      };
    }
    default:
      return { value: 0, pct: 0, done: false, label: '' };
  }
}

interface MissionsPanelProps {
  hud: HudSnapshot;
  open: boolean;
  onToggleOpen: () => void;
  selectedMissionId: string;
  onSelectMission: (id: string) => void;
  completedIds: string[];
  hideTrigger?: boolean;
}

export function MissionsPanel({
  hud,
  open,
  onToggleOpen,
  selectedMissionId,
  onSelectMission,
  completedIds,
  hideTrigger = false,
}: MissionsPanelProps) {
  const activeMission = MISSIONS.find((m) => m.id === selectedMissionId) ?? MISSIONS[0];
  const activeProgress = evaluateMissionProgress(activeMission, hud);
  const activeCompleted = completedIds.includes(activeMission.id);

  if (hideTrigger && !open) return null;

  return (
    <div
      style={
        hideTrigger
          ? {
              top: 'calc(3.85rem + env(safe-area-inset-top))',
              right: 'max(0.75rem, env(safe-area-inset-right))',
            }
          : undefined
      }
      className={
        hideTrigger
          ? 'pointer-events-auto fixed z-40'
          : 'pointer-events-auto mt-1.5 flex flex-col items-start'
      }
    >
      {!hideTrigger && (
        <button
          type="button"
          onClick={onToggleOpen}
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#090b10]/80 px-2.5 py-1.5 text-[11px] text-white/85 hover:bg-[#141923] hover:text-white transition-colors whitespace-nowrap"
        >
          <Target className="h-3.5 w-3.5 text-amber-400" />
          <span className="font-display font-semibold">
            Missions {completedIds.length}/{MISSIONS.length}
          </span>
          {!open && (
            <span className="hidden sm:inline text-white/55 font-sans">
              · {activeMission.title}
            </span>
          )}
          {open ? (
            <ChevronUp className="h-3 w-3 text-white/50" />
          ) : (
            <ChevronDown className="h-3 w-3 text-white/50" />
          )}
        </button>
      )}

      {/* Compact single-line progress bar for active mission when collapsed */}
      {!hideTrigger && !open && hud.started && (
        <div className="mt-1 flex items-center gap-2 px-0.5">
          <div className="h-1 w-28 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full transition-[width] duration-100"
              style={{
                width: `${activeCompleted ? 100 : activeProgress.pct}%`,
                backgroundColor: activeCompleted ? '#22c55e' : '#f59e0b',
              }}
            />
          </div>
          <span className="font-display text-[10px] tabular-nums text-white/70">
            {activeCompleted ? 'Complete' : activeProgress.label}
          </span>
        </div>
      )}

      {/* Expanded selectable mission list */}
      {open && (
        <div className={`${hideTrigger ? 'max-h-[calc(100dvh-4.75rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain touch-pan-y w-[min(18rem,calc(100vw-1.5rem-env(safe-area-inset-left)-env(safe-area-inset-right)))]' : 'mt-1.5 w-72'} rounded-xl border border-white/15 bg-[#090b10]/94 p-2.5 text-xs shadow-2xl`}>
          {hideTrigger && (
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-display text-xs font-semibold text-white">
                Missions ({completedIds.length}/{MISSIONS.length})
              </span>
              <button
                type="button"
                onClick={onToggleOpen}
                className="text-[11px] text-white/60 hover:text-white transition-colors"
              >
                Close
              </button>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            {MISSIONS.map((mission) => {
              const isDone = completedIds.includes(mission.id);
              const isSelected = mission.id === selectedMissionId;
              const prog = evaluateMissionProgress(mission, hud);

              return (
                <button
                  key={mission.id}
                  type="button"
                  onClick={() => onSelectMission(mission.id)}
                  className={`flex flex-col gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'border-amber-400/50 bg-white/10'
                      : 'border-white/5 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-white">
                      {mission.title}
                    </span>
                    {isDone ? (
                      <span
                        aria-label="Completed"
                        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-slate-950"
                      >
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    ) : (
                      <span className="font-display text-[10px] tabular-nums text-white/55">
                        {Math.round(prog.pct)}%
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-white/65 leading-snug">
                    {mission.description}
                  </p>

                  <div className="mt-0.5 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full transition-[width] duration-100"
                        style={{
                          width: `${isDone ? 100 : prog.pct}%`,
                          backgroundColor: isDone ? '#22c55e' : '#f59e0b',
                        }}
                      />
                    </div>
                    <span className="font-display text-[10px] tabular-nums text-white/60 whitespace-nowrap">
                      {isDone ? 'Done' : prog.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
