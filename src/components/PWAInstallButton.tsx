import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'lobby' | 'settings';
}

export function PWAInstallButton({ variant = 'lobby' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'settings'
            ? 'inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 hover:text-white transition-colors'
            : 'font-display inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/40 bg-[#090b10]/78 px-4 py-3 text-xs font-semibold tracking-wider text-cyan-200 hover:bg-cyan-500/20 hover:text-white transition-colors whitespace-nowrap'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'settings'
              ? 'inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white/85 hover:bg-white/15 hover:text-white transition-colors'
              : 'font-display inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-[#090b10]/78 px-4 py-3 text-xs font-semibold tracking-wider text-white/90 hover:bg-[#141923] hover:text-white transition-colors whitespace-nowrap'
          }
        >
          <Download className="h-4 w-4 shrink-0" />
          Install App
        </button>

        {showIOSGuide && (
          <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
            <div className="w-full max-w-xs rounded-xl border border-white/15 bg-[#090b10] p-5 text-left shadow-2xl">
              <h3 className="font-display text-base font-semibold text-white">
                Install on iPhone / iPad
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-white/75">
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-amber-500 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
