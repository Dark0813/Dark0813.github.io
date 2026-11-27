import { useEffect, useState } from 'react';
import { t } from '../i18n';

function isTouchPortrait() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const noFinePointer = !window.matchMedia('(any-pointer: fine)').matches;
  return coarse && noFinePointer && window.innerHeight > window.innerWidth;
}

/**
 * The game is laid out for landscape. A browser cannot rotate a phone by itself, so this
 * asks the player to turn the device and, where the platform allows it (Android Chrome in
 * fullscreen), enters fullscreen and locks the orientation straight away.
 */
export function OrientationGate() {
  const [portrait, setPortrait] = useState(isTouchPortrait);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    const update = () => setPortrait(isTouchPortrait());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    const query = window.matchMedia('(orientation: portrait)');
    query.addEventListener('change', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      query.removeEventListener('change', update);
    };
  }, []);

  // iOS Safari has no orientation lock; the button then just re-checks after the rotation.
  useEffect(() => {
    const orientation = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void> }) | undefined;
    setSupported(typeof orientation?.lock === 'function');
  }, []);

  if (!portrait) return null;

  const goLandscape = async () => {
    const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    try {
      if (!document.fullscreenElement) {
        if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
        else if (root.webkitRequestFullscreen) await root.webkitRequestFullscreen();
      }
    } catch {
      /* fullscreen can be blocked; the orientation prompt still stands */
    }
    try {
      const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      await orientation?.lock?.('landscape');
    } catch {
      /* unsupported on iOS Safari and outside fullscreen */
    }
    setPortrait(isTouchPortrait());
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-4 bg-ink-900/95 px-8 text-center backdrop-blur-sm">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <div className="relative h-9 w-16 rounded-lg border-2 border-brand-400/80 bg-brand-500/10">
          <span className="absolute inset-x-0 top-1.5 mx-auto h-1 w-4 rounded-full bg-brand-400/70" />
          <span className="absolute bottom-1.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-brand-400/70" />
        </div>
      </div>
      <p className="font-display text-xl uppercase tracking-widest text-white">{t('game.rotateTitle')}</p>
      <p className="max-w-xs text-xs leading-relaxed text-slate-400">{t('game.rotateHint')}</p>
      <button type="button" className="btn btn-primary" onClick={() => void goLandscape()}>
        {supported ? t('game.rotateCta') : t('game.rotateCtaManual')}
      </button>
    </div>
  );
}
