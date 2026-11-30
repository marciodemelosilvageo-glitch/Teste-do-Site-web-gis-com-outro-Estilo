import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AppLogo } from './AppLogo';
import { MOBILE_Z_INDEX } from '../constants/mobileZIndex';

export interface MapLoadingIndicatorProps {
  isLoading: boolean;
  statusText: string;
  isMobile?: boolean;
  isDarkMode?: boolean;
  loadingCount?: number;
  loadingTotal?: number;
  loadingCompleted?: number;
}

const SPINNER_TICKS = Array.from({ length: 12 }, (_, i) => i);
const SHOW_DELAY_MS = 150;
const MIN_VISIBLE_MS = 500;

const ActivitySpinner: React.FC<{ sizeClass?: string; reducedMotion?: boolean }> = ({
  sizeClass = 'w-6 h-6',
  reducedMotion = false,
}) => (
  <svg
    className={`${sizeClass} shrink-0`}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
  >
    {SPINNER_TICKS.map((i) => (
      <line
        key={i}
        x1="12"
        y1="2.75"
        x2="12"
        y2="6.25"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        transform={`rotate(${i * 30} 12 12)`}
        style={
          reducedMotion
            ? { opacity: 0.4 + (i / 12) * 0.5 }
            : {
                animation: 'iosActivityTickFade 1s linear infinite',
                animationDelay: `${((i - 12) / 12).toFixed(3)}s`,
              }
        }
      />
    ))}
  </svg>
);

export const MapLoadingIndicator: React.FC<MapLoadingIndicatorProps> = ({
  isLoading,
  statusText,
  isMobile = false,
  isDarkMode = false,
  loadingCount = 0,
  loadingTotal = 0,
  loadingCompleted = 0,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [visible, setVisible] = useState(false);
  const [isInitialSessionLoad, setIsInitialSessionLoad] = useState(true);

  const hasFinishedFirstShowRef = useRef(false);
  const visibleSinceRef = useRef<number | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const clearTimers = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };

    if (isLoading) {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }

      if (!visible && showTimerRef.current === null) {
        showTimerRef.current = window.setTimeout(() => {
          showTimerRef.current = null;
          visibleSinceRef.current = Date.now();
          setIsInitialSessionLoad(!hasFinishedFirstShowRef.current);
          setVisible(true);
        }, SHOW_DELAY_MS);
      }
    } else {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }

      if (visible && hideTimerRef.current === null) {
        const elapsed = visibleSinceRef.current ? Date.now() - visibleSinceRef.current : MIN_VISIBLE_MS;
        const remaining = Math.max(0, MIN_VISIBLE_MS - elapsed);

        hideTimerRef.current = window.setTimeout(() => {
          hideTimerRef.current = null;
          visibleSinceRef.current = null;
          hasFinishedFirstShowRef.current = true;
          setVisible(false);
        }, remaining);
      } else if (!visible && !hasFinishedFirstShowRef.current) {
        // Se a primeira carga terminou abaixo de 150ms, próximas cargas usam pílula
        hasFinishedFirstShowRef.current = true;
      }
    }

    return clearTimers;
  }, [isLoading, visible]);

  const effectiveTotal = Math.max(loadingTotal, loadingCount);
  const currentStep = Math.min(
    effectiveTotal,
    Math.max(1, loadingCompleted + (loadingCount > 0 ? 1 : 0))
  );
  const hasDeterminateProgress = effectiveTotal > 1 || (effectiveTotal === 1 && loadingCompleted > 0);
  const progressPct = effectiveTotal > 0
    ? Math.min(100, Math.max(8, Math.round((loadingCompleted / effectiveTotal) * 100)))
    : 0;

  const cleanLayerText = (statusText || 'Atualizando camada...')
    .replace(/^Carregando dados de\s+/i, '')
    .replace(/\.{3}$/, '');

  const pillText = effectiveTotal > 1
    ? `Carregando ${currentStep} de ${effectiveTotal} · ${cleanLayerText}`
    : `Carregando · ${cleanLayerText}`;

  const zIndex = isMobile ? MOBILE_Z_INDEX.LOADING_OVERLAY : 1000;

  return (
    <AnimatePresence>
      {visible && isInitialSessionLoad && (
        <div
          key="map-loading-initial-wrapper"
          style={{ zIndex }}
          className="pointer-events-none absolute inset-0 flex items-center justify-center p-4"
        >
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.16 }
                : {
                    opacity: { duration: 0.2 },
                    scale: { type: 'spring', stiffness: 320, damping: 26 },
                  }
            }
            className="pointer-events-none w-full max-w-[280px] rounded-3xl bg-white/70 dark:bg-[#1c1c1e]/70 backdrop-blur-xl border border-black/10 dark:border-white/15 shadow-2xl px-6 py-5 flex flex-col items-center gap-3.5 text-center"
          >
            <AppLogo
              isDarkMode={isDarkMode}
              variant="welcome"
              className="h-9 w-auto object-contain select-none"
            />

            <ActivitySpinner
              sizeClass="w-6 h-6 text-slate-600 dark:text-slate-300"
              reducedMotion={prefersReducedMotion}
            />

            <div role="status" aria-live="polite" className="w-full space-y-2">
              <p className="text-[13px] font-medium text-slate-800 dark:text-slate-100 tracking-tight">
                Carregando camadas…
              </p>

              <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden relative">
                {hasDeterminateProgress ? (
                  <div
                    style={{ width: `${progressPct}%` }}
                    className="h-full rounded-full bg-[#007AFF] transition-[width] duration-200 ease-out"
                  />
                ) : (
                  <div className="h-full w-2/5 rounded-full bg-[#007AFF] ios-progress-indeterminate" />
                )}
              </div>

              {statusText && (
                <p className="text-[11px] font-normal text-slate-500 dark:text-slate-400 truncate">
                  {statusText}
                </p>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {visible && !isInitialSessionLoad && (
        <div
          key="map-loading-pill-wrapper"
          style={{
            zIndex,
            top: isMobile ? 'calc(var(--mobile-top-inset, 12px) + 8px)' : '16px',
          }}
          className="pointer-events-none fixed sm:absolute left-1/2 -translate-x-1/2 flex justify-center px-3"
        >
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.72, y: -8 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.78, y: -6 }}
            transition={
              prefersReducedMotion
                ? { duration: 0.16 }
                : {
                    type: 'spring',
                    stiffness: 300,
                    damping: 26,
                    opacity: { duration: 0.18 },
                  }
            }
            role="status"
            aria-live="polite"
            className="pointer-events-none flex items-center gap-2.5 px-4 py-2 rounded-full bg-slate-900/90 dark:bg-black/85 backdrop-blur-xl border border-white/15 text-white shadow-xl max-w-[calc(100vw-6.5rem)] sm:max-w-md"
          >
            <ActivitySpinner
              sizeClass="w-4 h-4 text-slate-200"
              reducedMotion={prefersReducedMotion}
            />
            <span className="text-xs font-medium tracking-tight truncate">
              {pillText}
            </span>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
