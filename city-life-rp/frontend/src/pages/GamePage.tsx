import { useEffect, useRef, useState } from 'react';
import { getCityLayout } from '@city/shared';
import type { AnnouncementDto, PoiDef } from '@city/shared';
import { GameCanvas } from '../game/engine/GameCanvas';
import { Hud } from '../ui/Hud';
import { EscMenu, PanelHost } from '../ui/Menus';
import { Phone } from '../ui/Phone';
import { useAuth } from '../stores/authStore';
import { useFleet } from '../stores/fleetStore';
import { useGame } from '../stores/gameStore';
import { useWorld } from '../stores/worldStore';
import { useSettings } from '../stores/settingsStore';
import { api, getAccessToken, setAccessToken } from '../services/api';
import { netState, realtime } from '../services/realtime';
import { bindKeyboard } from '../game/state';
import { localPlayer } from '../game/state';
import { interiorZones } from '../game/world/InteriorScene';
import { enterInterior, exitInterior, refreshWallet } from '../lib/worldActions';
import { audio } from '../game/audio/audio';
import { Modal } from '../ui/common';
import { TouchControls } from '../ui/TouchControls';
import { OrientationGate } from '../ui/OrientationGate';
import { t, useUiLanguage } from '../i18n';

export default function GamePage() {
  const server = useGame((s) => s.server);
  const panel = useGame((s) => s.panel);
  const menuOpen = useGame((s) => s.menuOpen);
  const connectState = useGame((s) => s.connectState);
  const connectError = useGame((s) => s.connectError);
  const nearbyPoi = useGame((s) => s.nearbyPoi);
  const nearbyVehicleId = useGame((s) => s.nearbyVehicleId);
  const drivingId = useGame((s) => s.drivingVehicleId);
  const interior = useGame((s) => s.interior);

  const setPanel = useGame((s) => s.setPanel);
  const setMenu = useGame((s) => s.setMenu);
  const setConnect = useGame((s) => s.setConnect);
  const setWallet = useGame((s) => s.setWallet);
  const setMission = useGame((s) => s.setMission);
  const setDrivingVehicle = useGame((s) => s.setDrivingVehicle);
  const setAnnouncements = useGame((s) => s.setAnnouncements);
  const pushChat = useGame((s) => s.pushChat);
  const toast = useGame((s) => s.toast);

  const refreshProfile = useAuth((s) => s.refreshProfile);
  const refreshFleet = useFleet((s) => s.refresh);
  const setHour = useWorld((s) => s.setHour);
  const setPing = useWorld((s) => s.setPing);
  const settings = useSettings();

  const lang = useUiLanguage();
  const started = useRef(false);
  const [announcementModal, setAnnouncementModal] = useState<AnnouncementDto[] | null>(null);

  useEffect(() => {
    audio.init();
    audio.setVolumes(settings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    audio.setVolumes(settings);
  }, [settings.masterVolume, settings.musicVolume, settings.sfxVolume, settings]);

  useEffect(() => {
    if (settings.weather === 'rain') audio.setRain(true);
    else audio.setRain(false);
  }, [settings.weather]);

  // ---- connect + join -------------------------------------------------
  useEffect(() => {
    if (!server || started.current) return;
    started.current = true;
    let disposed = false;

    const start = async () => {
      setConnect('connecting');
      try {
        let token = getAccessToken();
        if (!token) {
          const refreshed = await api.auth.refresh();
          token = refreshed.accessToken;
          setAccessToken(token);
        }
        await realtime.connect(token);
        if (disposed) return;
        const result = await realtime.join(server.id);
        if (!result.ok || !result.you) throw new Error(result.error ?? t('game.joinFailed'));
        if (disposed) return;

        localPlayer.position.set(result.you.position.x, result.you.position.y, result.you.position.z);
        localPlayer.rotationY = result.you.position.rotationY;
        netState.selfCharacterId = result.you.characterId;

        for (const entry of result.chat ?? []) pushChat(entry);
        setAnnouncements(result.announcements ?? []);
        if (result.announcements && result.announcements.length > 0) setAnnouncementModal(result.announcements);
        setConnect('connected');

        const [wallet, missions] = await Promise.all([api.economy.summary().catch(() => null), api.jobs.missions().catch(() => [])]);
        if (wallet) setWallet(wallet);
        if (missions[0]) setMission(missions[0]);
        void refreshFleet();
        void refreshProfile();
      } catch (err) {
        if (disposed) return;
        const message = err instanceof Error ? err.message : 'Connection failed';
        setConnect('error', message);
        toast(message, 'error');
      }
    };

    void start();
    return () => {
      disposed = true;
      // React StrictMode mounts effects twice in development, and a server switch re-runs
      // this effect. Releasing the guard here lets the next mount connect instead of
      // leaving the player on the "connecting" overlay forever.
      started.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server?.id]);

  // ---- periodic sync --------------------------------------------------
  useEffect(() => {
    const interval = window.setInterval(() => {
      setPing(netState.ping);
      void refreshWallet();
    }, 4000);
    return () => window.clearInterval(interval);
  }, [setPing]);

  // ---- interaction probing -------------------------------------------
  useEffect(() => {
    const probe = () => {
      const state = useGame.getState();
      if (state.drivingVehicleId) {
        state.setNearbyPoi(null);
        state.setNearbyVehicle(null);
        return;
      }
      if (state.interior) {
        const def = getCityLayout().interiors.find((i) => i.key === state.interior);
        if (!def) return;
        const zones = interiorZones(state.interior, def.origin.y, def.size.depth);
        let best: (typeof zones)[number] | null = null;
        let bestDistance = Number.POSITIVE_INFINITY;
        for (const zone of zones) {
          const distance = Math.hypot(localPlayer.position.x - (def.origin.x + zone.x), localPlayer.position.z - (def.origin.z + zone.z));
          if (distance < zone.radius && distance < bestDistance) {
            best = zone;
            bestDistance = distance;
          }
        }
        state.setNearbyPoi(
          best
            ? ({
                id: `iz:${best.action}`,
                kind: 'PLAZA',
                name: best.label,
                x: def.origin.x + best.x,
                z: def.origin.z + best.z,
                rotationY: 0,
              } satisfies PoiDef)
            : null,
        );
        state.setNearbyVehicle(null);
        return;
      }

      let bestPoi: PoiDef | null = null;
      let bestDistance = 6;
      for (const poi of getCityLayout().pois) {
        const distance = Math.hypot(localPlayer.position.x - poi.x, localPlayer.position.z - poi.z);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestPoi = poi;
        }
      }
      state.setNearbyPoi(bestPoi);

      let nearestVehicle: string | null = null;
      let nearestDistance = 10;
      for (const vehicle of netState.vehicles) {
        const distance = Math.hypot(localPlayer.position.x - vehicle.x, localPlayer.position.z - vehicle.z);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestVehicle = vehicle.id;
        }
      }
      state.setNearbyVehicle(nearestVehicle);
    };
    probe();
    const interval = window.setInterval(probe, 240);
    return () => window.clearInterval(interval);
  }, []);

  const interact = async () => {
    const state = useGame.getState();
    const poi = state.nearbyPoi;
    if (!poi) {
      toast(t('game.nothingHere'), 'info');
      return;
    }
    if (poi.id.startsWith('iz:')) {
      const action = poi.id.slice(3);
      if (action === 'EXIT') {
        exitInterior();
        return;
      }
      if (action === 'BANK') {
        setPanel('phone');
        return;
      }
      if (action === 'VEHICLES' || action === 'PROPERTIES' || action === 'JOBS') {
        setPanel(action === 'VEHICLES' ? 'vehicles' : action === 'PROPERTIES' ? 'properties' : 'jobs');
        return;
      }
      if (action === 'HEAL') {
        toast(t('game.hospitalTodo'), 'error');
        return;
      }
      if (action === 'POLICE') {
        toast(t('game.policeInfo'), 'info');
        return;
      }
      if (action === 'REST') {
        const saved = await api.players.savePosition({
          x: localPlayer.position.x,
          y: localPlayer.position.y,
          z: localPlayer.position.z,
          rotationY: localPlayer.rotationY,
        }).then(() => true).catch(() => false);
        toast(saved ? t('game.restSaved') : t('game.restFailed'), saved ? 'success' : 'error');
        return;
      }
      return;
    }
    if (poi.interior) {
      enterInterior(poi.interior);
      audio.uiConfirm();
      return;
    }
    toast(t('game.noInterior', { name: poi.name }), 'info');
  };

  const toggleVehicle = async () => {
    const state = useGame.getState();
    if (state.drivingVehicleId) {
      const result = await realtime.exitVehicle();
      setDrivingVehicle(null);
      audio.stopEngine();
      if (result.position) {
        localPlayer.position.set(result.position.x, result.position.y, result.position.z);
        localPlayer.rotationY = result.position.rotationY;
      }
      return;
    }
    const id = state.nearbyVehicleId;
    if (!id) {
      toast(t('game.walkCloser'), 'info');
      return;
    }
    const result = await realtime.enterVehicle(id);
    if (!result.ok) {
      toast(result.message ?? t('game.cannotEnter'), 'error');
      return;
    }
    setDrivingVehicle(id);
    audio.startEngine();
  };

  // ---- keyboard -------------------------------------------------------
  useEffect(() => {
    const unbind = bindKeyboard((event) => {
      if (event.code === 'Escape') {
        if (useGame.getState().panel) setPanel(null);
        else if (useGame.getState().menuOpen) setMenu(false);
        else setMenu(true);
        if (document.pointerLockElement) document.exitPointerLock();
        return;
      }
      if (event.code === 'Tab') {
        event.preventDefault();
        setPanel(useGame.getState().panel === 'inventory' ? null : 'inventory');
        return;
      }
      if (event.code === 'KeyM') {
        setPanel(useGame.getState().panel === 'map' ? null : 'map');
        return;
      }
      if (event.code === 'KeyP') {
        setPanel(useGame.getState().panel === 'phone' ? null : 'phone');
        return;
      }
      if (event.code === 'KeyE') void interact();
      if (event.code === 'KeyF') void toggleVehicle();
      if (event.code === 'KeyH' && useGame.getState().drivingVehicleId) audio.horn();
    });
    return unbind;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearbyPoi, nearbyVehicleId, drivingId, interior, panel, menuOpen]);

  useEffect(() => {
    const onHide = () => {
      realtime.leave();
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-ink-900">
      <GameCanvas />
      <div key={lang} className="contents">
        <Hud />
        <TouchControls onInteract={() => void interact()} onVehicle={() => void toggleVehicle()} />
        <PanelHost />
        {panel === 'phone' && <Phone />}
        <EscMenu />
      </div>
      <OrientationGate />

      {connectState !== 'connected' && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-ink-900/95">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
          <p className="font-display text-lg uppercase tracking-widest text-white">
            {connectState === 'error' ? t('game.connectionFailed') : t('game.connecting')}
          </p>
          <p className="max-w-md text-center text-xs text-slate-400">
            {connectState === 'error' ? connectError ?? t('game.connectionErrorHint') : t('game.connectingHint')}
          </p>
          {connectState === 'error' && (
            <button type="button" className="btn btn-primary" onClick={() => useGame.getState().setServer(null)}>
              {t('game.backToServers')}
            </button>
          )}
        </div>
      )}

      {announcementModal && (
        <Modal
          title={announcementModal[0].title}
          onClose={() => setAnnouncementModal(null)}
          footer={
            <button type="button" className="btn btn-primary" onClick={() => setAnnouncementModal(null)}>
              {t('game.understood')}
            </button>
          }
        >
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-300">{announcementModal[0].body}</p>
          {announcementModal.length > 1 && (
            <p className="text-[11px] text-slate-500">{t('game.moreAnnouncements', { count: announcementModal.length - 1 })}</p>
          )}
        </Modal>
      )}
    </div>
  );
}
