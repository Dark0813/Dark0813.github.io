import * as THREE from 'three';

/**
 * All city textures are generated procedurally at runtime with canvas.
 * No external texture assets are required, and nothing is licensed to a third
 * party. Replace `facadeTextures` with a bitmap loader when PBR texture packs
 * arrive (see docs/ASSETS.md).
 */
const cache = new Map<string, THREE.Texture>();

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [canvas, ctx];
}

function toTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.Texture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number, count: number) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const s = Math.random() * 2 + 0.4;
    ctx.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},${alpha})`;
    ctx.fillRect(x, y, s, s);
  }
}

export function asphaltTexture(): THREE.Texture {
  const key = 'asphalt';
  const hit = cache.get(key);
  if (hit) return hit;
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#2c2f33';
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, 0.06, 3200);
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 26; i++) {
    ctx.beginPath();
    ctx.moveTo(Math.random() * 256, Math.random() * 256);
    ctx.lineTo(Math.random() * 256, Math.random() * 256);
    ctx.stroke();
  }
  const tex = toTexture(canvas, 8, 8);
  cache.set(key, tex);
  return tex;
}

export function sidewalkTexture(): THREE.Texture {
  const key = 'sidewalk';
  const hit = cache.get(key);
  if (hit) return hit;
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#9a9d9f';
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, 0.14, 2600);
  ctx.strokeStyle = 'rgba(70,72,74,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  const tex = toTexture(canvas, 3, 3);
  cache.set(key, tex);
  return tex;
}

export function grassTexture(): THREE.Texture {
  const key = 'grass';
  const hit = cache.get(key);
  if (hit) return hit;
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#3f5d33';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = `hsl(${95 + Math.random() * 25}, ${28 + Math.random() * 20}%, ${24 + Math.random() * 16}%)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = toTexture(canvas, 12, 12);
  cache.set(key, tex);
  return tex;
}

export function plazaTexture(): THREE.Texture {
  const key = 'plaza';
  const hit = cache.get(key);
  if (hit) return hit;
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#b3ab9c';
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 256, 0.12, 2200);
  ctx.strokeStyle = 'rgba(90,86,78,0.5)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  const tex = toTexture(canvas, 6, 6);
  cache.set(key, tex);
  return tex;
}

export function roofTexture(): THREE.Texture {
  const key = 'roof';
  const hit = cache.get(key);
  if (hit) return hit;
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#4a4d52';
  ctx.fillRect(0, 0, 128, 128);
  noise(ctx, 128, 128, 0.1, 1200);
  const tex = toTexture(canvas, 2, 2);
  cache.set(key, tex);
  return tex;
}

export interface FacadeTexture {
  map: THREE.Texture;
  emissiveMap: THREE.Texture;
}

/** Window-grid facade with a matching emissive map for night lighting. */
export function facadeTexture(style: string, base: string, accent: string, cols: number, rows: number): FacadeTexture {
  const key = `facade:${style}:${base}:${accent}:${cols}:${rows}`;
  const cached = cache.get(key);
  if (cached) {
    const emissive = cache.get(`${key}:e`);
    if (emissive) return { map: cached, emissiveMap: emissive };
  }

  const w = 256;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  const [glow, gctx] = makeCanvas(w, h);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  gctx.fillStyle = '#000';
  gctx.fillRect(0, 0, w, h);

  // panel / brick lines
  if (style === 'BRICK') {
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 3;
    for (let y = 0; y < h; y += 12) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (style === 'GLASS') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, 'rgba(255,255,255,0.12)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.02)');
    grad.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  const padX = w / (cols * 6);
  const padY = h / (rows * 6);
  const cellW = (w - padX * 2) / cols;
  const cellH = (h - padY * 2) / rows;
  const winW = cellW * 0.62;
  const winH = cellH * 0.58;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = padX + c * cellW + (cellW - winW) / 2;
      const y = padY + r * cellH + (cellH - winH) / 2;
      const lit = Math.random() > (style === 'GLASS' ? 0.45 : 0.6);
      ctx.fillStyle = lit ? accent : style === 'GLASS' ? 'rgba(22,34,46,0.9)' : 'rgba(30,38,46,0.85)';
      ctx.fillRect(x, y, winW, winH);
      // frame, mullion and sill give the windows depth without extra geometry
      ctx.strokeStyle = 'rgba(12,16,22,0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, winW, winH);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + winW / 2, y);
      ctx.lineTo(x + winW / 2, y + winH);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(x - 2, y + winH, winW + 4, 3);
      if (lit) {
        const warmth = Math.random() > 0.5 ? '#ffd79a' : '#c8e7ff';
        gctx.fillStyle = warmth;
        gctx.globalAlpha = 0.55 + Math.random() * 0.45;
        gctx.fillRect(x, y, winW, winH);
        gctx.globalAlpha = 1;
      }
    }
  }

  // ground-floor shopfront band
  const baseH = h * 0.14;
  const baseGrad = ctx.createLinearGradient(0, h - baseH, 0, h);
  baseGrad.addColorStop(0, 'rgba(10,16,24,0.92)');
  baseGrad.addColorStop(1, 'rgba(18,26,36,0.98)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, h - baseH, w, baseH);
  ctx.fillStyle = 'rgba(120,200,255,0.18)';
  for (let x = 12; x < w - 12; x += 54) ctx.fillRect(x, h - baseH + 12, 38, baseH - 26);
  gctx.fillStyle = 'rgba(150,215,255,0.35)';
  for (let x = 12; x < w - 12; x += 54) gctx.fillRect(x, h - baseH + 12, 38, baseH - 26);

  const map = toTexture(canvas, 1, 1);
  const emissiveMap = toTexture(glow, 1, 1);
  cache.set(key, map);
  cache.set(`${key}:e`, emissiveMap);
  return { map, emissiveMap };
}

/** Billboard label sprite for points of interest (replaces the per-frame HTML overlay). */
export function poiLabelTexture(text: string): THREE.Texture {
  const key = `poi:${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(8,12,20,0.82)';
  ctx.beginPath();
  ctx.roundRect(8, 26, 496, 76, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(92,200,255,0.7)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#a6e0ff';
  ctx.font = 'bold 42px Inter, "Noto Sans KR", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 22), 256, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

export function signTexture(text: string, background = '#0b1220', color = '#e6f2ff'): THREE.Texture {
  const key = `sign:${text}:${background}:${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = 'rgba(120,190,255,0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = color;
  ctx.font = 'bold 58px Rajdhani, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 20), 256, 66);
  const tex = toTexture(canvas, 1, 1);
  cache.set(key, tex);
  return tex;
}

export function nameTagTexture(name: string, role?: string): THREE.Texture {
  const key = `tag:${name}:${role ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [canvas, ctx] = makeCanvas(256, 64);
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(8,12,20,0.72)';
  ctx.beginPath();
  ctx.roundRect(6, 8, 244, 48, 12);
  ctx.fill();
  ctx.fillStyle = role && role !== 'PLAYER' ? '#ffd166' : '#e8f4ff';
  ctx.font = 'bold 26px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 16), 128, 33);
  const tex = toTexture(canvas, 1, 1);
  cache.set(key, tex);
  return tex;
}
