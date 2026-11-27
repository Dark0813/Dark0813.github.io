import { useEffect, useRef } from 'react';
import { getCityLayout } from '@city/shared';
import { netState } from '../services/realtime';
import { localPlayer } from '../game/state';

const DISTRICTS: Record<string, string> = {
  DOWNTOWN: '#243447',
  RESIDENTIAL: '#283a2c',
  SUBURBAN: '#333126',
  INDUSTRIAL: '#392c25',
  AIRPORT: '#2b2f45',
  HARBOR: '#1f3340',
};

/** Live minimap: city blocks, POIs, traffic participants and your heading. */
export function Minimap({ size = 208, onOpen }: { size?: number; onOpen?: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layout = useRef(getCityLayout());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const city = layout.current;
    const extent = city.halfExtent + 30;
    const scale = size / (extent * 2);
    let raf = 0;

    const toScreen = (x: number, z: number) => [size / 2 + x * scale, size / 2 + z * scale] as const;

    const draw = () => {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#070b10';
      ctx.fillRect(0, 0, size, size);

      for (const block of city.blocks) {
        const [sx, sy] = toScreen(block.x - block.size / 2, block.z - block.size / 2);
        ctx.fillStyle = block.kind === 'PARK' || block.kind === 'PLAZA' ? '#2f4429' : DISTRICTS[block.district] ?? '#232a33';
        ctx.fillRect(sx, sy, block.size * scale, block.size * scale);
      }

      ctx.strokeStyle = '#3b4655';
      ctx.lineWidth = Math.max(1, 22 * scale * 0.5);
      for (const road of city.roads) {
        ctx.beginPath();
        if (road.axis === 'z') {
          const [sx] = toScreen(road.at, 0);
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, size);
        } else {
          const [, sy] = toScreen(0, road.at);
          ctx.moveTo(0, sy);
          ctx.lineTo(size, sy);
        }
        ctx.stroke();
      }

      for (const poi of city.pois) {
        const [px, py] = toScreen(poi.x, poi.z);
        ctx.fillStyle = '#5cc8ff';
        ctx.beginPath();
        ctx.arc(px, py, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const vehicle of netState.vehicles) {
        const [vx, vy] = toScreen(vehicle.x, vehicle.z);
        ctx.fillStyle = vehicle.driverId ? '#f1c40f' : 'rgba(200,200,200,0.55)';
        ctx.fillRect(vx - 1.6, vy - 1.6, 3.2, 3.2);
      }

      for (const player of netState.players) {
        if (player.characterId === netState.selfCharacterId) continue;
        const [px, py] = toScreen(player.x, player.z);
        ctx.fillStyle = '#e9eef5';
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      const [sx, sy] = toScreen(localPlayer.position.x, localPlayer.position.z);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-localPlayer.rotationY);
      ctx.fillStyle = '#5cc8ff';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4, 5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      raf = window.requestAnimationFrame(draw);
    };

    raf = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(raf);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      onClick={onOpen}
      className={`rounded-xl border border-white/15 bg-ink-900/80 shadow-hud ${onOpen ? 'cursor-pointer' : ''}`}
      style={{ width: size, height: size }}
    />
  );
}
