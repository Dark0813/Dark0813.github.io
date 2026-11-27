/**
 * End-to-end smoke test against a running API + socket server.
 *
 *   npm run smoke
 *
 * Requires the API to be running on port 4000 (npm run dev) and an administrator
 * bootstrapped with `npm run admin:create` (ADMIN_EMAIL / ADMIN_PASSWORD in .env).
 */
import 'dotenv/config';
import { io, type Socket } from 'socket.io-client';

const API = process.env.SMOKE_API ?? 'http://127.0.0.1:4000/api';
const SOCKET_URL = process.env.SMOKE_SOCKET ?? 'http://127.0.0.1:4000';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    failures.push(name);
    console.log(`  FAIL  ${name}`, detail === undefined ? '' : JSON.stringify(detail));
  }
}

interface ApiResult {
  status: number;
  body: any;
  cookies: string[];
}

async function api(path: string, init: RequestInit = {}, token?: string, cookie?: string): Promise<ApiResult> {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(init.headers as Record<string, string>) };
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${API}${path}`, { ...init, headers });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body, cookies: res.headers.getSetCookie?.() ?? [] };
}

const post = (path: string, data: unknown, token?: string, cookie?: string) =>
  api(path, { method: 'POST', body: JSON.stringify(data) }, token, cookie);
const patch = (path: string, data: unknown, token?: string) =>
  api(path, { method: 'PATCH', body: JSON.stringify(data) }, token);
const get = (path: string, token?: string) => api(path, { method: 'GET' }, token);

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function connect(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket'], reconnection: false });
    const timer = setTimeout(() => reject(new Error('socket connect timeout')), 8000);
    socket.once('ready', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(new Error(`socket connect_error: ${err.message}`));
    });
  });
}

function join(socket: Socket, serverId: string): Promise<any> {
  return new Promise((resolve) => socket.emit('join', { serverId }, resolve));
}

function emitAck(socket: Socket, event: string, payload: unknown): Promise<any> {
  return new Promise((resolve) => socket.emit(event, payload, resolve));
}

async function main() {
  console.log('CITY LIFE RP ONLINE - smoke test\n');
  const stamp = Date.now().toString(36);

  const health = await get('/health');
  check('health endpoint returns ok', health.status === 200 && health.body.ok === true, health.body);

  // ---------------- admin sign-in ----------------
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    console.log('  SKIP  admin flow (ADMIN_EMAIL / ADMIN_PASSWORD not set in .env)');
  }
  const adminLogin = await post('/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  check('administrator can sign in', adminLogin.status === 200 && adminLogin.body?.user?.role === 'SUPER_ADMIN', adminLogin.body);
  const adminToken: string = adminLogin.body?.accessToken;

  // ---------------- registration ----------------
  const password = 'SmokeTest123!';
  const aEmail = `smoke.a.${stamp}@citylife.test`;
  const bEmail = `smoke.b.${stamp}@citylife.test`;
  const aNick = `SmokeA${stamp.slice(-5)}`;
  const bNick = `SmokeB${stamp.slice(-5)}`;

  const regA = await post('/auth/register', { email: aEmail, password, nickname: aNick });
  check('player A registers with a character', regA.status === 201 && Boolean(regA.body?.character?.id), regA.body);
  const regB = await post('/auth/register', { email: bEmail, password, nickname: bNick });
  check('player B registers', regB.status === 201 && Boolean(regB.body?.character?.id), regB.body);

  const tokenA = regA.body?.accessToken as string;
  const tokenB = regB.body?.accessToken as string;
  const charA = regA.body?.character;
  const charB = regB.body?.character;

  const dup = await post('/auth/register', { email: aEmail, password, nickname: `${aNick}x` });
  check('duplicate email is rejected', dup.status === 409, dup.body);

  const weak = await post('/auth/register', { email: `weak.${stamp}@citylife.test`, password: 'short', nickname: `Weak${stamp.slice(-4)}` });
  check('weak password is rejected', weak.status === 400, weak.body);

  // ---------------- session refresh ----------------
  const loginAgain = await post('/auth/login', { email: aEmail, password });
  const refreshCookie = loginAgain.cookies.find((c) => c.startsWith('clr_refresh='));
  check('login returns httpOnly refresh cookie', Boolean(refreshCookie), loginAgain.cookies);
  const refreshed = await post('/auth/refresh', {}, undefined, refreshCookie?.split(';')[0]);
  check('refresh token rotates into a new access token', refreshed.status === 200 && typeof refreshed.body?.accessToken === 'string', refreshed.body);

  const noAuth = await get('/me');
  check('protected route rejects anonymous callers', noAuth.status === 401, noAuth.body);

  // ---------------- servers + multiplayer ----------------
  const servers = await get('/servers');
  check('server list is served from the database', Array.isArray(servers.body) && servers.body.length >= 1, servers.body);
  const serverId = servers.body[0].id as string;
  const joinInfo = await post(`/servers/${serverId}/join`, {}, tokenA);
  check('join endpoint validates the room', joinInfo.status === 200 && Boolean(joinInfo.body?.playerId), joinInfo.body);

  const socketA = await connect(tokenA);
  const socketB = await connect(tokenB);
  check('two authenticated sockets connect', socketA.connected && socketB.connected);

  const joinA = await join(socketA, serverId);
  const joinB = await join(socketB, serverId);
  check('player A joins the room', joinA?.ok === true, joinA);
  check('player B joins the room', joinB?.ok === true, joinB);

  // wait for a snapshot and assert both players are present for B
  const snapshots: any[] = [];
  socketB.on('snapshot', (snap) => snapshots.push(snap));

  // walk 2m from the real spawn point (the server clamps anything larger)
  const start = joinA?.you?.position ?? { x: 0, z: 0 };
  const targetX = start.x + 2;
  const targetZ = start.z + 2;
  socketA.emit('move', { x: targetX, y: 0, z: targetZ, rotationY: 0.5, animation: 'run', vehicleId: null });
  await wait(600);
  const latest = snapshots[snapshots.length - 1];
  const playersInSnapshot = latest?.players ?? [];
  const aInSnapshot = playersInSnapshot.find((p: any) => p.characterId === charA.id);
  check('snapshots broadcast both players to clients', playersInSnapshot.length >= 2, playersInSnapshot.length);
  check('remote movement is replicated', Boolean(aInSnapshot) && Math.abs(aInSnapshot.x - targetX) < 3, aInSnapshot);

  // server-side speed clamp: 400m in one tick must be corrected
  socketA.emit('move', { x: 400, y: 0, z: 400, rotationY: 0, animation: 'run', vehicleId: null });
  await wait(400);
  const afterCheat = snapshots[snapshots.length - 1]?.players?.find((p: any) => p.characterId === charA.id);
  check('movement validation clamps teleport attempts', Boolean(afterCheat) && Math.abs(afterCheat.x) < 100, afterCheat);

  const chatReceived = new Promise<any>((resolve) => socketB.once('chat', resolve));
  await emitAck(socketA, 'chat', { channel: 'GLOBAL', body: 'smoke test hello' });
  const chatEntry = await Promise.race([chatReceived, wait(2000).then(() => null)]);
  check('global chat is delivered to other players', chatEntry?.body === 'smoke test hello', chatEntry);

  const whisperDenied = await emitAck(socketA, 'chat', { channel: 'WHISPER', body: 'psst' });
  check('whisper without a target is rejected', whisperDenied?.ok === false, whisperDenied);

  // ---------------- economy ----------------
  const deposit = await post('/economy/deposit', { amount: 300 }, tokenA);
  check('cash deposit moves money into the bank', deposit.status === 200 && deposit.body?.bank >= 300, deposit.body);

  const balanceNow = (await get('/economy/summary', tokenA)).body.bank as number;
  const overdraw = await post('/economy/withdraw', { amount: Math.min(1_900_000, balanceNow + 500) }, tokenA);
  check('withdraw beyond balance is rejected', overdraw.status === 409, overdraw.body);

  const transfer = await post('/economy/transfer', { toName: charB.name, amount: 100, memo: 'smoke' }, tokenA);
  check('peer transfer succeeds', transfer.status === 200 && transfer.body?.recipient === charB.name, transfer.body);

  const ledgerB = await get('/economy/transactions', tokenB);
  check('transfer appears in the recipient ledger', Array.isArray(ledgerB.body?.rows) && ledgerB.body.rows.some((r: any) => r.type === 'TRANSFER_IN'), ledgerB.body);

  // ---------------- admin economy adjustment ----------------
  const search = await get(`/admin/players?query=${encodeURIComponent(aEmail)}`, adminToken);
  const rowA = search.body?.rows?.[0];
  check('admin can search players', search.status === 200 && Boolean(rowA), search.body);

  const detailA = await get(`/admin/players/${rowA.id}`, adminToken);
  check('admin player detail loads', detailA.status === 200 && Boolean(detailA.body?.player?.accountId), detailA.status);
  const accountA = detailA.body?.player?.accountId as string;

  const adjust = await post('/admin/economy/adjust', { accountId: accountA, target: 'cash', amount: 250000, reason: 'smoke test grant' }, adminToken);
  check('admin can adjust game currency', adjust.status === 200 && adjust.body?.after > adjust.body?.before, adjust.body);

  const forbidden = await get('/admin/stats/overview', tokenB);
  check('player token cannot read admin dashboard', forbidden.status === 403, forbidden.status);

  // ---------------- vehicles ----------------
  const catalog = await get('/vehicles/catalog');
  check('vehicle catalogue loads', Array.isArray(catalog.body) && catalog.body.length >= 5, catalog.body?.length);

  const buy = await post('/vehicles/buy', { modelKey: 'sedan', color: '#223344' }, tokenA);
  check('player buys a vehicle', buy.status === 201 && Boolean(buy.body?.vehicle?.id), buy.body);

  const vehicles = await get('/vehicles', tokenA);
  check('owned vehicle is persisted', Array.isArray(vehicles.body) && vehicles.body.length === 1, vehicles.body);

  const lock = await post(`/vehicles/${buy.body.vehicle.id}/lock`, {}, tokenA);
  check('vehicle lock toggles', lock.status === 200 && lock.body?.locked === false, lock.body);

  const tooFar = await emitAck(socketA, 'vehicle:enter', { vehicleId: buy.body.vehicle.id });
  check('vehicle entry enforces proximity', tooFar?.ok === false, tooFar);

  // ---------------- jobs & missions ----------------
  const jobs = await get('/jobs', tokenA);
  const taxi = jobs.body.find((j: any) => j.key === 'TAXI_DRIVER');
  check('job catalogue includes taxi driver', Boolean(taxi), jobs.body?.length);

  const hired = await post('/jobs/TAXI_DRIVER/apply', {}, tokenA);
  check('player is hired', hired.status === 201, hired.body);

  const missionStart = await post('/jobs/missions/start', {}, tokenA);
  check('mission is generated server side', missionStart.status === 201 && Boolean(missionStart.body?.mission?.id), missionStart.body);
  const mission = missionStart.body?.mission;

  const wrongPlace = await post(
    '/jobs/missions/advance',
    { missionId: mission.id, x: mission.destination.x, z: mission.destination.z },
    tokenA,
  );
  check('mission rejects finishing before pickup', wrongPlace.status === 400, wrongPlace.body);

  const pickup = await post('/jobs/missions/advance', { missionId: mission.id, x: mission.origin.x, z: mission.origin.z }, tokenA);
  check('mission advances at the pickup point', pickup.status === 200 && pickup.body?.stage === 1, pickup.body);

  const cashBefore = (await get('/economy/summary', tokenA)).body.cash;
  const completed = await post('/jobs/missions/advance', { missionId: mission.id, x: mission.destination.x, z: mission.destination.z }, tokenA);
  check('mission completes and pays the reward', completed.status === 200 && completed.body?.completed === true, completed.body);
  const cashAfter = (await get('/economy/summary', tokenA)).body.cash;
  check('reward is credited exactly once', cashAfter - cashBefore === mission.reward, { cashBefore, cashAfter, reward: mission.reward });

  const replay = await post('/jobs/missions/advance', { missionId: mission.id, x: mission.destination.x, z: mission.destination.z }, tokenA);
  check('completed mission cannot be replayed', replay.status === 422, replay.body);

  // ---------------- reports & moderation ----------------
  const report = await post('/social/reports', { targetCharacterId: charA.id, targetName: charA.name, category: 'OTHER', reason: 'smoke test report' }, tokenB);
  check('player can file a report', report.status === 201, report.body);

  const reports = await get('/admin/reports', adminToken);
  check('admin sees the report queue', reports.status === 200 && reports.body.rows.some((r: any) => r.id === report.body.id), reports.status);

  const resolved = await post(`/admin/reports/${report.body.id}/resolve`, { status: 'RESOLVED', resolution: 'smoke test resolution' }, adminToken);
  check('admin resolves the report', resolved.status === 200, resolved.body);

  // ---------------- announcements & settings ----------------
  const announcement = await post('/admin/announcements', { title: `Smoke ${stamp}`, body: 'Automated test announcement', level: 'INFO' }, adminToken);
  check('admin publishes an announcement', announcement.status === 201, announcement.body);

  const publicAnnouncements = await get('/social/announcements');
  check('announcement is publicly readable', publicAnnouncements.status === 200 && publicAnnouncements.body.some((a: any) => a.title === `Smoke ${stamp}`), publicAnnouncements.status);

  const settings = await get('/admin/settings', adminToken);
  check('admin reads game settings', settings.status === 200 && typeof settings.body?.maxPlayersDefault === 'number', settings.body);

  const settingsUpdate = await patch('/admin/settings', { baseSalaryMultiplier: 1.05, reason: 'smoke test' }, adminToken);
  check('admin updates game settings', settingsUpdate.status === 200 && Math.abs(settingsUpdate.body.baseSalaryMultiplier - 1.05) < 0.001, settingsUpdate.body);
  await patch('/admin/settings', { baseSalaryMultiplier: 1, reason: 'smoke test reset' }, adminToken);

  // ---------------- character creation guard rails ----------------
  const characterUnauth = await post('/character', { name: 'NoAuth', appearance: {} });
  check('character creation requires authentication', characterUnauth.status === 401, characterUnauth.status);

  const characterInvalid = await post('/character', { name: 'ab', appearance: {} }, tokenA);
  check('character creation validates input', characterInvalid.status === 400, characterInvalid.body);

  // ---------------- audit trail ----------------
  const auditLog = await get('/admin/audit', adminToken);
  const actions = (auditLog.body?.rows ?? []).map((r: any) => r.action);
  check('audit log records the economy adjustment', actions.includes('ECONOMY_ADJUST'), actions.slice(0, 8));
  check('audit log records the settings change', actions.includes('SETTINGS_MANAGE'), actions.slice(0, 8));
  check('audit log records the report resolution', actions.includes('REPORT_RESOLVE'), actions.slice(0, 8));

  const overview = await get('/admin/stats/overview', adminToken);
  check('admin overview reports live data', overview.status === 200 && overview.body.totalUsers >= 2 && overview.body.onlineNow >= 2, {
    users: overview.body?.totalUsers,
    online: overview.body?.onlineNow,
  });

  const timeseries = await get('/admin/stats/timeseries?metric=registrations&days=7', adminToken);
  check('dashboard timeseries returns buckets', Array.isArray(timeseries.body) && timeseries.body.length === 7, timeseries.body);

  // ---------------- housekeeping ----------------
  socketA.emit('leave');
  socketB.emit('leave');
  await wait(300);
  socketA.close();
  socketB.close();

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.log('Failed checks:\n - ' + failures.join('\n - '));
  }
}

const hardTimeout = setTimeout(() => {
  console.error('\nsmoke test timed out after 90s');
  process.exit(1);
}, 90_000);
hardTimeout.unref?.();

main()
  .then(() => {
    console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
  })
  .catch((err) => {
    console.error('smoke test crashed:', err);
    process.exit(1);
  });
