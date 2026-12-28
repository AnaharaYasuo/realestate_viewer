'use client';

import { useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import { useBlockingLoadingState } from '@/lib/api/loadingTracker';

interface GlobalLoadingOverlayProps {
  /** Optional explicit activation (e.g. initial IAP session check). */
  forceActive?: boolean;
  /** Optional label used when forceActive is true and no tracker request is active. */
  forceLabel?: string;
}

/**
 * Full-screen blocking loading overlay (DADS v2.18.5 / WCAG 2.2 AA).
 * Displays a spinning loading icon paired with a visible Japanese status label,
 * blocks pointer/touch events, and blocks keyboard interaction while active.
 */
export default function GlobalLoadingOverlay({
  forceActive = false,
  forceLabel = '読み込み中...',
}: GlobalLoadingOverlayProps) {
  const state = useBlockingLoadingState();
  const isActive = forceActive || state.active;
  const label = state.active ? state.label : forceLabel;

  useEffect(() => {
    if (!isActive || typeof document === 'undefined') return;

    // Release active focus so Enter/Space cannot re-trigger background controls.
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const blockKeyboard = (event: KeyboardEvent) => {
      // Allow browser/OS shortcuts (e.g. reload Cmd+R / F5), block page interaction keys.
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'F5') return;
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener('keydown', blockKeyboard, { capture: true });
    return () => {
      window.removeEventListener('keydown', blockKeyboard, { capture: true });
    };
  }, [isActive]);

  if (!isActive) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="global-loading-overlay"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onTouchStart={(e) => {
        e.stopPropagation();
      }}
      className="fixed inset-0 z-[100] bg-[#1a1a1a]/45 backdrop-blur-[1px] flex items-center justify-center p-4 cursor-wait select-none overscroll-contain"
    >
      <div className="es-loading-card w-full max-w-[360px] rounded-xl bg-white border-2 border-[#00428c] px-6 py-7 text-center shadow-xl">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#f0f9ff] border border-[#0066be]">
          <Loader2
            className="h-7 w-7 text-[#00428c] es-loading-spinner"
            aria-hidden="true"
          />
        </div>
        <p className="text-[16px] font-bold leading-snug text-[#1a1a1a]">
          {label}
        </p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#4d4d4d]">
          処理が完了するまで操作できません。しばらくお待ちください。
        </p>
      </div>
    </div>
  );
}
