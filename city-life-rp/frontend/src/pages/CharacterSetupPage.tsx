import { useState } from 'react';
import { Canvas } from '@react-three/fiber';
import type { Appearance } from '@city/shared';
import { useAuth } from '../stores/authStore';
import { api } from '../services/api';
import { CharacterMesh } from '../game/player/CharacterMesh';
import { t } from '../i18n';
import { LanguageSwitch } from '../ui/LanguageSwitch';

export default function CharacterSetupPage() {
  const { user, setCharacter, logout } = useAuth();
  const [name, setName] = useState(user?.nickname ?? '');
  const [look, setLook] = useState<Appearance>({
    skin: '#c68642',
    shirt: '#2d6cdf',
    pants: '#26303f',
    shoes: '#191c22',
    hair: '#241a12',
    hat: 'none',
    build: 'average',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.players.createCharacter(name, look);
      setCharacter(result.character);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('setup.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-900 p-6">
      <div className="panel w-full max-w-2xl p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.4em] text-brand-400">{t('setup.tag')}</p>
            <h1 className="font-display text-2xl font-semibold uppercase tracking-wide text-white">{t('setup.title')}</h1>
            <p className="text-xs text-slate-400">{t('setup.subtitle')}</p>
          </div>
          <LanguageSwitch />
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <form onSubmit={submit} className="space-y-3">
            <label className="block">
              <span className="label">{t('setup.name')}</span>
              <input className="input" required minLength={3} maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            {(['skin', 'shirt', 'pants', 'shoes', 'hair'] as const).map((key) => (
              <div key={key} className="flex items-center justify-between">
                <span className="text-xs capitalize text-slate-400">{t(`setup.${key}`)}</span>
                <input type="color" value={look[key]} onChange={(e) => setLook({ ...look, [key]: e.target.value })} className="h-8 w-16 rounded border border-white/10 bg-transparent" />
              </div>
            ))}
            <div className="flex gap-2">
              <label className="flex-1">
                <span className="label">{t('setup.hat')}</span>
                <select className="input" value={look.hat} onChange={(e) => setLook({ ...look, hat: e.target.value as Appearance['hat'] })}>
                  <option value="none">{t('setup.hat.none')}</option>
                  <option value="cap">{t('setup.hat.cap')}</option>
                  <option value="beanie">{t('setup.hat.beanie')}</option>
                </select>
              </label>
              <label className="flex-1">
                <span className="label">{t('setup.build')}</span>
                <select className="input" value={look.build} onChange={(e) => setLook({ ...look, build: e.target.value as Appearance['build'] })}>
                  <option value="slim">{t('setup.build.slim')}</option>
                  <option value="average">{t('setup.build.average')}</option>
                  <option value="broad">{t('setup.build.broad')}</option>
                </select>
              </label>
            </div>
            {error && <p className="rounded border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-red-200">{error}</p>}
            <button type="submit" className="btn btn-primary w-full" disabled={busy}>
              {busy ? t('setup.creating') : t('setup.submit')}
            </button>
            <button type="button" className="btn w-full" onClick={() => void logout()}>
              {t('server.signOut')}
            </button>
          </form>

          <div className="h-64 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-ink-700 to-ink-900">
            {/* CharacterMesh uses R3F hooks, so it must render inside a Canvas. */}
            <Canvas
              shadows
              dpr={[1, 2]}
              gl={{ antialias: true, alpha: false }}
              camera={{ fov: 38, near: 0.1, far: 20, position: [0, 0.1, 3.2] }}
              onCreated={({ gl }) => gl.setClearColor('#0d1219')}
            >
              <ambientLight intensity={0.75} />
              <directionalLight position={[2.5, 4, 3]} intensity={1.5} castShadow />
              <directionalLight position={[-3, 2, -2.5]} intensity={0.45} color="#7fb3ff" />
              <group position={[0, -0.9, 0]}>
                <CharacterMesh appearance={look} animation="idle" />
              </group>
              <mesh rotation-x={-Math.PI / 2} receiveShadow>
                <circleGeometry args={[0.85, 48]} />
                <meshStandardMaterial color="#161d29" roughness={0.9} />
              </mesh>
            </Canvas>
          </div>
        </div>
      </div>
    </div>
  );
}
