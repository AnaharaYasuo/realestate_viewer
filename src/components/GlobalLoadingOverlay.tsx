'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useBlockingLoadingState } from '@/lib/api/loadingTracker';

/** Delay before showing visual scrim/spinner to avoid flicker on fast responses. */
export const LOADING_SHOW_DELAY_MS = 500;

/** Minimum duration to keep the visual spinner shown once displayed. */
export const LOADING_MIN_VISIBLE_MS = 350;

interface GlobalLoadingOverlayProps {
  /** Optional explicit activation (e.g. initial IAP session check). */
  forceActive?: boolean;
  /** Optional label used when forceActive is true and no tracker request is active. */
  forceLabel?: string;
  /** Delay in ms before displaying the visual spinner overlay (default: 500ms). */
  showDelayMs?: number;
  /** Minimum time in ms to keep the visual overlay visible once shown (default: 350ms). */
  minVisibleMs?: number;
}

/**
 * Full-screen blocking loading overlay (DADS v2.18.5 / WCAG 2.2 AA).
 * - Immediately (0ms) blocks pointer/touch/keyboard interaction via a transparent
 *   lock layer + focus release while awaiting API responses.
 * - Delays visual scrim & spinner rendering by 500ms so fast responses never flicker.
 * - Once visible, keeps the spinner shown for at least 350ms for smooth dismissal.
 */
export default function GlobalLoadingOverlay({
  forceActive = false,
  forceLabel = '読み込み中...',
  showDelayMs = LOADING_SHOW_DELAY_MS,
  minVisibleMs = LOADING_MIN_VISIBLE_MS,
}: Readonly<GlobalLoadingOverlayProps>) {
  const state = useBlockingLoadingState();
  const isActive = forceActive || state.active;
  const activeLabel = state.active ? state.label : forceLabel;

  const [showVisual, setShowVisual] = useState(false);
  const [visibleLabel, setVisibleLabel] = useState(activeLabel);
  const shownAtRef = useRef<number | null>(null);
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isActive) {
      setVisibleLabel(activeLabel);
    }
  }, [isActive, activeLabel]);

  useEffect(() => {
    const clearTimers = () => {
      if (showTimerRef.current) {
        clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };

    clearTimers();

    if (isActive) {
      if (!showVisual) {
        showTimerRef.current = setTimeout(() => {
          shownAtRef.current = Date.now();
          setShowVisual(true);
        }, showDelayMs);
      }
      return clearTimers;
    }

    if (showVisual) {
      const elapsed = shownAtRef.current === null ? minVisibleMs : Date.now() - shownAtRef.current;
      const remaining = Math.max(0, minVisibleMs - elapsed);
      hideTimerRef.current = setTimeout(() => {
        shownAtRef.current = null;
        setShowVisual(false);
      }, remaining);
    }

    return clearTimers;
  }, [isActive, showVisual, showDelayMs, minVisibleMs]);

  const isBlocking = isActive || showVisual;

  useEffect(() => {
    if (!isBlocking || typeof document === 'undefined') return;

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
  }, [isBlocking]);

  if (!isBlocking) return null;

  if (!showVisual) {
    return (
      <div
        aria-hidden="true"
        data-testid="global-loading-lock"
        className="fixed inset-0 z-[100] cursor-wait select-none overscroll-contain pointer-events-auto"
      />
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="global-loading-overlay"
      className="fixed inset-0 z-[100] bg-[#1a1a1a]/45 backdrop-blur-[1px] flex items-center justify-center p-4 cursor-wait select-none overscroll-contain pointer-events-auto"
    >
      <div className="es-loading-card w-full max-w-[360px] rounded-xl bg-white border-2 border-[#00428c] px-6 py-7 text-center shadow-xl">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#f0f9ff] border border-[#0066be]">
          <Loader2
            className="h-7 w-7 text-[#00428c] es-loading-spinner"
            aria-hidden="true"
          />
        </div>
        <p className="text-[16px] font-bold leading-snug text-[#1a1a1a]">
          {visibleLabel}
        </p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#4d4d4d]">
          処理が完了するまで操作できません。しばらくお待ちください。
        </p>
      </div>
    </div>
  );
}
