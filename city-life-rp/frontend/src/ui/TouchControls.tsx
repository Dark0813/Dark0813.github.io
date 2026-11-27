import { useEffect, useRef, useState } from 'react';
import { keyState } from '../game/state';
import { t } from '../i18n';
import { useDesktopLayout } from './useDesktopLayout';

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;
const DEAD_ZONE = 0.34;

function clearMoveKeys() {
  for (const code of MOVE_KEYS) keyState.delete(code);
}

function applyStick(x: number, y: number) {
  clearMoveKeys();
  if (y < -DEAD_ZONE) keyState.add('KeyW');
  if (y > DEAD_ZONE) keyState.add('KeyS');
  if (x > DEAD_ZONE) keyState.add('KeyD');
  if (x < -DEAD_ZONE) keyState.add('KeyA');
}

/**
 * On-screen controls for touch devices. They write into the same `keyState` set the keyboard
 * uses, so walking, driving and the vehicle handbrake behave identically without a second
 * input path. Camera look is handled by dragging anywhere else on the canvas.
 */
export function TouchControls({ onInteract, onVehicle }: { onInteract: () => void; onVehicle: () => void }) {
  const desktop = useDesktopLayout();
  const padRef = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [sprinting, setSprinting] = useState(false);

  useEffect(() => {
    return () => {
      clearMoveKeys();
      keyState.delete('ShiftLeft');
      keyState.delete('Space');
    };
  }, []);

  const setSprint = (on: boolean) => {
    setSprinting(on);
    if (on) keyState.add('ShiftLeft');
    else keyState.delete('ShiftLeft');
  };

  const updateStick = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const radius = rect.width / 2;
    const dx = clientX - (rect.left + radius);
    const dy = clientY - (rect.top + radius);
    const distance = Math.hypot(dx, dy);
    const limit = radius - 14;
    const scale = distance > limit ? limit / distance : 1;
    const x = (dx * scale) / limit;
    const y = (dy * scale) / limit;
    setKnob({ x: x * (limit - 4), y: y * (limit - 4) });
    applyStick(x, y);
  };

  const releaseStick = () => {
    activePointer.current = null;
    setKnob({ x: 0, y: 0 });
    clearMoveKeys();
  };

  // Landscape phones are wider than 640px but still have no mouse: hide on the desktop layout only.
  if (desktop) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none">
      {/* movement stick */}
      <div
        ref={padRef}
        role="button"
        aria-label={t('touch.stick')}
        className="pointer-events-auto absolute bottom-6 left-5 h-32 w-32 touch-none rounded-full border border-white/20 bg-ink-900/60 backdrop-blur-md [@media(max-height:430px)]:bottom-3 [@media(max-height:430px)]:left-3 [@media(max-height:430px)]:h-24 [@media(max-height:430px)]:w-24"
        onPointerDown={(event) => {
          event.preventDefault();
          activePointer.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          updateStick(event.clientX, event.clientY);
        }}
        onPointerMove={(event) => {
          if (activePointer.current !== event.pointerId) return;
          updateStick(event.clientX, event.clientY);
        }}
        onPointerUp={(event) => {
          if (activePointer.current !== event.pointerId) return;
          releaseStick();
        }}
        onPointerCancel={releaseStick}
        onPointerLeave={(event) => {
          if (activePointer.current === event.pointerId) releaseStick();
        }}
      >
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-10 w-10 rounded-full border border-brand-400/40 bg-brand-500/25" />
        </div>
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 rounded-full border border-brand-300/70 bg-brand-400/70 shadow-hud"
          style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
        />
      </div>

      {/* action buttons */}
      <div className="pointer-events-auto absolute bottom-6 right-4 grid grid-cols-2 gap-2.5 [@media(max-height:430px)]:bottom-3 [@media(max-height:430px)]:right-3 [@media(max-height:430px)]:gap-2">
        <button
          type="button"
          aria-label={t('touch.interact')}
          className="flex h-16 w-16 touch-none flex-col items-center justify-center rounded-full border [@media(max-height:430px)]:h-12 [@media(max-height:430px)]:w-12 border-brand-300/50 bg-brand-500/80 text-[10px] font-semibold text-ink-900 shadow-hud active:scale-95"
          onPointerDown={(event) => {
            event.preventDefault();
            onInteract();
          }}
        >
          <span className="text-lg leading-none">E</span>
          <span>{t('touch.interact')}</span>
        </button>
        <button
          type="button"
          aria-label={t('touch.vehicle')}
          className="flex h-16 w-16 touch-none flex-col items-center justify-center rounded-full border [@media(max-height:430px)]:h-12 [@media(max-height:430px)]:w-12 border-white/25 bg-ink-800/85 text-[10px] font-semibold text-slate-100 shadow-hud active:scale-95"
          onPointerDown={(event) => {
            event.preventDefault();
            onVehicle();
          }}
        >
          <span className="text-lg leading-none">F</span>
          <span>{t('touch.vehicle')}</span>
        </button>
        <button
          type="button"
          aria-label={t('touch.jump')}
          className="flex h-16 w-16 touch-none flex-col items-center justify-center rounded-full border [@media(max-height:430px)]:h-12 [@media(max-height:430px)]:w-12 border-white/25 bg-ink-800/85 text-[10px] font-semibold text-slate-100 shadow-hud active:scale-95"
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            keyState.add('Space');
          }}
          onPointerUp={() => keyState.delete('Space')}
          onPointerCancel={() => keyState.delete('Space')}
          onPointerLeave={() => keyState.delete('Space')}
        >
          <span className="text-lg leading-none">⤒</span>
          <span>{t('touch.jump')}</span>
        </button>
        <button
          type="button"
          aria-label={t('touch.run')}
          aria-pressed={sprinting}
          className={`flex h-16 w-16 touch-none flex-col items-center justify-center rounded-full border text-[10px] font-semibold shadow-hud active:scale-95 ${
            sprinting ? 'border-brand-300/70 bg-brand-400/80 text-ink-900' : 'border-white/25 bg-ink-800/85 text-slate-100'
          }`}
          onPointerDown={(event) => {
            event.preventDefault();
            setSprint(!sprinting);
          }}
        >
          <span className="text-lg leading-none">»</span>
          <span>{t('touch.run')}</span>
        </button>
      </div>
    </div>
  );
}
