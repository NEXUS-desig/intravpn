'use strict';
/**
 * IntraVPN 桌面客户端主进程（Windows / Linux）
 * 负责：窗口与托盘、账号会话、设备绑定、WireGuard 隧道控制、心跳与流量统计。
 * 日志与错误统一使用「code + params」形式，由渲染层按语言本地化。
 */
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, clipboard, shell, nativeImage, safeStorage } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { Store } = require('./lib/store');
const wg = require('./lib/wireguard');

const DEFAULT_SERVER = 'http://127.0.0.1:8000';
const DEFAULT_SETTINGS = { routing: 'split', autoConnect: false, autoStart: false };
const FORCE_MOCK = process.env.INTRANET_VPN_FORCE_MOCK === '1' || process.argv.includes('--mock');

const TRAY_I18N = {
  zh: { show: '显示主界面', connect: '连接', disconnect: '断开连接', quit: '退出 IntraVPN', status: '状态：{s}', connected: '已连接', connecting: '正在连接…', disconnected: '未连接' },
  en: { show: 'Show window', connect: 'Connect', disconnect: 'Disconnect', quit: 'Quit IntraVPN', status: 'Status: {s}', connected: 'Connected', connecting: 'Connecting…', disconnected: 'Disconnected' },
};

app.setName('IntraVPN');
if (!app.requestSingleInstanceLock()) {
  app.exit(0);
}

let store;
let win = null;
let tray = null;
let tunnel = null;
let devices = [];
let logs = [];
let polling = false;
let heartbeatTick = 0;
let tickCount = 0;

const conn = { status: 'disconnected', since: null, error: '', errorCode: '', deviceId: null };

/* ---------------- 基础工具 ---------------- */
function format(tpl, params) {
  return String(tpl).replace(/\{(\w+)\}/g, (_, k) => (params && params[k] !== undefined && params[k] !== null ? String(params[k]) : ''));
}

/** 记录一条带 code 的日志；fallback 为英文兜底文案（用于控制台输出与旧版本兼容）。 */
function log(level, code, params = {}, fallback = '') {
  const entry = { t: Date.now(), level, code, params, msg: format(fallback || code, params) };
  logs.push(entry);
  if (logs.length > 300) logs = logs.slice(-300);
  const line = `[${new Date(entry.t).toLocaleTimeString('en-GB', { hour12: false })}] ${entry.msg}`;
  if (level === 'error') console.error(line); else console.log(line);
}

/** 构造带错误码的客户端错误，渲染层按 code 翻译。 */
function appErr(code, fallback, params) {
  const err = new Error(fallback);
  err.code = code;
  if (params) err.params = params;
  return err;
}

function trayText(key, vars) {
  const lang = store.get('lang', 'zh') === 'en' ? 'en' : 'zh';
  return format(TRAY_I18N[lang][key] || key, vars);
}

function seal(text) {
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return 'enc:' + safeStorage.encryptString(text).toString('base64');
    }
  } catch (_) { /* 回退到明文编码 */ }
  return 'raw:' + Buffer.from(text, 'utf8').toString('base64');
}

function unseal(value) {
  if (!value) return '';
  try {
    if (value.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(value.slice(4), 'base64'));
    if (value.startsWith('raw:')) return Buffer.from(value.slice(4), 'base64').toString('utf8');
  } catch (_) { /* ignore */ }
  return '';
}

function getSecret(deviceId) {
  const secrets = store.get('secrets', {});
  return unseal(secrets[deviceId]);
}

function setSecret(deviceId, privateKey) {
  const secrets = store.get('secrets', {});
  secrets[deviceId] = seal(privateKey);
  store.set('secrets', secrets);
}

function deleteSecret(deviceId) {
  const secrets = store.get('secrets', {});
  delete secrets[deviceId];
  store.set('secrets', secrets);
}

function settings() {
  return Object.assign({}, DEFAULT_SETTINGS, store.get('settings', {}));
}

function currentDevice() {
  return devices.find((d) => d.id === store.get('currentDeviceId', '')) || null;
}

/* ---------------- 服务端 API ---------------- */
async function api(p, opts = {}) {
  const base = String(store.get('serverUrl', DEFAULT_SERVER)).replace(/\/+$/, '');
  const headers = { 'Content-Type': 'application/json' };
  const token = store.get('token', '');
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(base + '/api/v1' + p, {
      method: opts.method || 'GET',
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(opts.timeout || 15000),
    });
  } catch (err) {
    if (err && err.name === 'TimeoutError') {
      throw appErr('err.timeout', 'Request timed out. Please try again.');
    }
    throw appErr('err.network', 'Cannot reach the server. Check the server address and network.');
  }
  let data = null;
  try { data = await res.json(); } catch (_) { /* ignore */ }
  if (!res.ok) {
    let msg = (data && data.detail) || `Request failed (${res.status})`;
    if (Array.isArray(msg)) msg = msg.map((m) => m.msg || JSON.stringify(m)).join('; ');
    if (res.status === 401 && !opts.noAuthRedirect) {
      store.remove('token');
      const err = new Error(msg);
      err.code = 'err.sessionExpired';
      throw err;
    }
    throw new Error(msg);
  }
  return data;
}

/* ---------------- 状态快照 ---------------- */
function snapshot() {
  const cur = currentDevice();
  const backend = tunnel ? tunnel.backend : { labelCode: 'backend.mockUnsupported', label: 'Mock tunnel' };
  return {
    loggedIn: !!store.get('token', ''),
    user: store.get('user', null),
    serverUrl: store.get('serverUrl', DEFAULT_SERVER),
    settings: settings(),
    devices: devices.map((d) => Object.assign({}, d, { hasKey: !!getSecret(d.id) })),
    currentDeviceId: cur ? cur.id : '',
    connection: Object.assign({}, conn),
    tunnel: {
      mode: tunnel ? tunnel.mode : 'mock',
      available: tunnel ? !!tunnel.backend.available : false,
      isMock: tunnel ? tunnel.isMock : true,
      labelCode: backend.labelCode || 'backend.mockUnsupported',
      label: backend.label || 'Mock tunnel',
    },
    locale: app.getLocale(),
    platform: process.platform,
    hostname: os.hostname(),
    version: app.getVersion(),
    logs: logs.slice(-200),
  };
}

function push() {
  if (win && !win.isDestroyed()) {
    win.webContents.send('state:update', snapshot());
  }
  updateTray();
}

async function refreshDevices(silent = false) {
  if (!store.get('token', '')) {
    devices = [];
    return;
  }
  const data = await api('/devices');
  devices = data.items || [];
  const currentId = store.get('currentDeviceId', '');
  if (!devices.some((d) => d.id === currentId)) {
    const preferred = devices.find((d) => getSecret(d.id)) || devices[0];
    store.set('currentDeviceId', preferred ? preferred.id : '');
  }
  if (!silent) push();
}

/* ---------------- 托盘 ---------------- */
function trayIcon() {
  const candidates = [path.join(__dirname, 'assets', 'tray.png'), path.join(__dirname, 'assets', 'icon.png')];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      const img = nativeImage.createFromPath(c);
      if (!img.isEmpty()) return img.resize({ width: 16, height: 16 });
    }
  }
  return nativeImage.createEmpty();
}

function updateTray() {
  if (!tray) return;
  const connected = conn.status === 'connected';
  const stateText = connected ? trayText('connected') : conn.status === 'connecting' ? trayText('connecting') : trayText('disconnected');
  const statusText = connected && currentDevice() ? `${trayText('connected')} · ${currentDevice().name}` : stateText;
  tray.setToolTip(`IntraVPN · ${statusText}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: trayText('status', { s: statusText }), enabled: false },
    { type: 'separator' },
    { label: trayText('show'), click: () => showWindow() },
    connected
      ? { label: trayText('disconnect'), click: () => doDisconnect().catch(() => {}) }
      : { label: trayText('connect'), enabled: !!store.get('token', '') && !!currentDevice(), click: () => doConnect().catch(() => {}) },
    { type: 'separator' },
    { label: trayText('quit'), click: () => quitApp() },
  ]));
}

function createTray() {
  try {
    tray = new Tray(trayIcon());
    tray.on('click', () => showWindow());
    updateTray();
  } catch (err) {
    log('warn', 'tray.unavailable', { error: err.message }, 'System tray unavailable: {error}');
  }
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function quitApp() {
  app.isQuitting = true;
  app.quit();
}

/* ---------------- 窗口 ---------------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1000,
    height: 700,
    minWidth: 900,
    minHeight: 620,
    title: 'IntraVPN',
    backgroundColor: '#f5f6f8',
    show: false,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => {
    if (!process.argv.includes('--hidden')) win.show();
  });
  win.on('close', (e) => {
    if (!app.isQuitting && tray) {
      e.preventDefault();
      win.hide();
    }
  });
}

/* ---------------- 认证 ---------------- */
async function doLogin({ serverUrl, email, password }) {
  const url = String(serverUrl || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) throw appErr('err.badServer', 'Server address must start with http:// or https://');
  store.set('serverUrl', url);
  const data = await api('/auth/login', { method: 'POST', body: { email: String(email || '').trim(), password }, noAuthRedirect: true });
  store.set('token', data.token);
  store.set('user', data.user);
  log('info', 'auth.loginOk', { email: data.user.email }, 'Signed in as {email}');
  await refreshDevices();
  push();
  if (settings().autoConnect && currentDevice() && getSecret(currentDevice().id)) {
    setTimeout(() => doConnect().catch((e) => log('error', 'tunnel.autoConnectFailed', { error: e.message }, 'Auto-connect failed: {error}')), 600);
  }
  return { user: data.user };
}

async function doRegister({ serverUrl, email, password, name, inviteCode }) {
  const url = String(serverUrl || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) throw appErr('err.badServer', 'Server address must start with http:// or https://');
  store.set('serverUrl', url);
  const data = await api('/auth/register', {
    method: 'POST',
    body: { email: String(email || '').trim(), password, name: String(name || '').trim(), invite_code: String(inviteCode || '').trim() },
    noAuthRedirect: true,
  });
  store.set('token', data.token);
  store.set('user', data.user);
  log('info', 'auth.registered', { email: data.user.email }, 'Registered and signed in as {email}');
  devices = [];
  await refreshDevices(true);
  push();
  return { user: data.user };
}

async function doLogout() {
  if (conn.status === 'connected' || conn.status === 'connecting') {
    await doDisconnect().catch(() => {});
  }
  store.remove('token');
  store.remove('user');
  devices = [];
  log('info', 'auth.logout', {}, 'Signed out');
  push();
}

/* ---------------- 设备 ---------------- */
async function doBind({ name }) {
  if (!store.get('token', '')) throw appErr('err.notLoggedIn', 'Please sign in first');
  const host = os.hostname();
  const deviceName = String(name || host || 'My device').trim().slice(0, 40);
  const { privateKey, publicKey } = wg.generateKeyPair();
  const platform = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : process.platform;
  const bundle = await api('/devices', {
    method: 'POST',
    body: { name: deviceName, platform, public_key: publicKey },
  });
  setSecret(bundle.device.id, privateKey);
  store.set('currentDeviceId', bundle.device.id);
  log('info', 'device.bound', { name: deviceName, ip: bundle.device.ip }, 'Device bound: {name} (VPN IP {ip})');
  await refreshDevices();
  push();
  return { device: bundle.device };
}

async function doRemoveDevice(id) {
  if (conn.deviceId === id && (conn.status === 'connected' || conn.status === 'connecting')) {
    await doDisconnect().catch(() => {});
  }
  await api(`/devices/${id}`, { method: 'DELETE' });
  deleteSecret(id);
  log('info', 'device.unbound', {}, 'Device unbound');
  await refreshDevices();
  push();
  return {};
}

async function doSelectDevice(id) {
  if (conn.status === 'connected' || conn.status === 'connecting') {
    throw appErr('err.switchWhileConnected', 'Disconnect before switching devices');
  }
  if (!devices.some((d) => d.id === id)) throw appErr('err.deviceNotFound', 'Device not found');
  store.set('currentDeviceId', id);
  push();
  return {};
}

/* ---------------- 连接 / 断开 ---------------- */
async function buildConfFor(device) {
  const bundle = await api(`/devices/${device.id}/connection`);
  const priv = getSecret(device.id);
  if (!priv) throw appErr('err.noKey', 'This device\u2019s private key is not on this computer. Bind this computer again.');
  const s = settings();
  const allowedIps = s.routing === 'full' ? bundle.full_tunnel_allowed_ips : bundle.allowed_ips;
  const conf = wg.buildConfig({
    privateKey: priv,
    address: bundle.address,
    dns: bundle.server.dns,
    peerPublicKey: bundle.server.public_key,
    endpoint: bundle.server.endpoint,
    allowedIps,
  });
  return { conf, bundle, allowedIps, routing: s.routing };
}

async function doConnect() {
  if (conn.status === 'connected' || conn.status === 'connecting') return {};
  const device = currentDevice();
  if (!device) throw appErr('err.noDevice', 'No device bound yet. Bind this computer on the Devices page first.');
  conn.status = 'connecting';
  conn.error = '';
  conn.errorCode = '';
  conn.deviceId = device.id;
  push();
  try {
    const { conf, bundle, allowedIps, routing } = await buildConfFor(device);
    const res = await tunnel.connect(conf);
    if (!res.ok) {
      const e = appErr(res.code || 'err.tunnelFailed', res.error || 'Failed to establish the tunnel');
      throw e;
    }
    conn.status = 'connected';
    conn.since = Date.now();
    heartbeatTick = 0;
    log('info', 'tunnel.connected', {
      name: device.name,
      endpoint: bundle.server.endpoint,
      mode: routing === 'full' ? 'full' : 'split',
      ips: allowedIps,
    }, 'Connected: {name} · {endpoint} · {mode}');
    push();
    // 立即上报一次心跳，让网关侧尽快显示在线
    api(`/devices/${device.id}/heartbeat`, { method: 'POST', body: { rx: 0, tx: 0 }, timeout: 6000 })
      .then(() => refreshDevices(true)).catch(() => {});
    return {};
  } catch (err) {
    conn.status = 'disconnected';
    conn.since = null;
    conn.error = err.message;
    conn.errorCode = err.code || '';
    log('error', 'tunnel.connectFailed', { error: err.message }, 'Connection failed: {error}');
    push();
    throw err;
  }
}

async function doDisconnect() {
  if (conn.status === 'disconnected') return {};
  const wasConnected = conn.status === 'connected';
  conn.status = 'disconnecting';
  push();
  try {
    const res = await tunnel.disconnect();
    if (!res.ok) log('warn', 'tunnel.disconnectWarn', { error: res.error || '' }, 'Issue while disconnecting: {error}');
  } catch (err) {
    log('warn', 'tunnel.disconnectWarn', { error: err.message }, 'Issue while disconnecting: {error}');
  }
  conn.status = 'disconnected';
  conn.since = null;
  conn.deviceId = null;
  conn.error = '';
  conn.errorCode = '';
  if (wasConnected) log('info', 'tunnel.disconnected', {}, 'Disconnected');
  push();
  return {};
}

function deviceForConfig(id) {
  if (id) {
    const d = devices.find((x) => x.id === id);
    if (!d) throw appErr('err.deviceNotFound', 'Device not found');
    return d;
  }
  return currentDevice();
}

async function copyConfig({ id } = {}) {
  const device = deviceForConfig(id);
  if (!device) throw appErr('err.noDevice', 'No device bound yet. Bind this computer on the Devices page first.');
  const { conf } = await buildConfFor(device);
  clipboard.writeText(conf);
  log('info', 'config.copied', {}, 'WireGuard config copied to clipboard (contains the private key — keep it secret)');
  return {};
}

async function exportConfig({ id } = {}) {
  const device = deviceForConfig(id);
  if (!device) throw appErr('err.noDevice', 'No device bound yet. Bind this computer on the Devices page first.');
  const { conf } = await buildConfFor(device);
  const safeName = String(device.name).replace(/[\\/:*?"<>|]/g, '_');
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'WireGuard .conf',
    defaultPath: `${safeName}.conf`,
    filters: [{ name: 'WireGuard config', extensions: ['conf'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  fs.writeFileSync(filePath, conf, { mode: 0o600 });
  log('info', 'config.exported', { path: filePath }, 'Config exported: {path} (contains the private key — keep it safe)');
  return { path: filePath };
}

/* ---------------- 设置 ---------------- */
function applyAutoStart(enabled) {
  try {
    app.setLoginItemSettings({ openAtLogin: enabled, args: ['--hidden'] });
  } catch (err) {
    log('warn', 'settings.autoStartFailed', { error: err.message }, 'Failed to change auto-start: {error}');
  }
}

async function updateSettings(patch) {
  const next = Object.assign(settings(), patch);
  if (!['split', 'full'].includes(next.routing)) next.routing = 'split';
  next.autoConnect = !!next.autoConnect;
  next.autoStart = !!next.autoStart;
  store.set('settings', next);
  if (patch.autoStart !== undefined) applyAutoStart(next.autoStart);
  if (patch.routing !== undefined && conn.status === 'connected') {
    log('info', 'settings.routingChanged', {}, 'Routing mode changed — reconnect to apply');
  }
  push();
  return { settings: next };
}

async function setLang({ lang }) {
  store.set('lang', lang === 'en' ? 'en' : 'zh');
  updateTray();
  return {};
}

/* ---------------- 后台轮询 / 心跳 ---------------- */
async function tick() {
  if (polling) return;
  polling = true;
  try {
    if (store.get('token', '')) {
      await refreshDevices(true);
      tickCount++;
      // 真实隧道：每 15 秒确认一次接口仍在运行
      if (conn.status === 'connected' && !tunnel.isMock && tickCount % 3 === 0) {
        const running = await tunnel.isRunning().catch(() => false);
        if (!running) {
          conn.status = 'disconnected';
          conn.since = null;
          conn.deviceId = null;
          log('warn', 'tunnel.detectedDown', {}, 'Tunnel went down');
        }
      }
      // 心跳：保持在线状态；模拟模式下同时累加流量，便于演示统计
      if (conn.status === 'connected') {
        heartbeatTick++;
        if (heartbeatTick >= 6) {
          heartbeatTick = 0;
          const rx = tunnel.isMock ? Math.floor(200 * 1024 + Math.random() * 900 * 1024) : 0;
          const tx = tunnel.isMock ? Math.floor(20 * 1024 + Math.random() * 150 * 1024) : 0;
          api(`/devices/${conn.deviceId}/heartbeat`, { method: 'POST', body: { rx, tx }, timeout: 6000 })
            .then(() => refreshDevices(true)).catch(() => {});
        }
      }
      push();
    }
  } catch (err) {
    if (err.code === 'err.sessionExpired' || /401|登录已过期/.test(err.message)) {
      store.remove('token');
      store.remove('user');
      devices = [];
      log('warn', 'auth.expired', {}, 'Session expired — please sign in again');
      push();
    }
  } finally {
    polling = false;
  }
}

/* ---------------- IPC ---------------- */
function handle(channel, fn) {
  ipcMain.handle(channel, async (_event, payload) => {
    try {
      const res = await fn(payload || {});
      return Object.assign({ ok: true }, res || {});
    } catch (err) {
      return { ok: false, error: err.message || String(err), code: err.code || '' };
    }
  });
}

function registerIpc() {
  handle('state:get', async () => ({ state: snapshot() }));
  handle('auth:login', doLogin);
  handle('auth:register', doRegister);
  handle('auth:logout', doLogout);
  handle('devices:refresh', async () => { await refreshDevices(); return {}; });
  handle('devices:bind', doBind);
  handle('devices:remove', ({ id }) => doRemoveDevice(id));
  handle('devices:select', ({ id }) => doSelectDevice(id));
  handle('vpn:connect', doConnect);
  handle('vpn:disconnect', doDisconnect);
  handle('config:copy', copyConfig);
  handle('config:export', exportConfig);
  handle('settings:update', updateSettings);
  handle('lang:set', setLang);
  handle('logs:clear', async () => { logs = []; push(); return {}; });
  handle('shell:open-server', async () => { await shell.openExternal(String(store.get('serverUrl', DEFAULT_SERVER)) + '/admin/'); return {}; });
  handle('app:quit', async () => { quitApp(); return {}; });
  handle('window:minimize', async () => { if (win) win.minimize(); return {}; });
  // 调试辅助：把当前窗口画面保存为 PNG（仅在带 --capture 启动时启用）
  handle('debug:capture', async (payload) => {
    if (!process.argv.includes('--capture')) throw new Error('capture debugging is disabled');
    const out = typeof payload === 'string' ? payload : (payload && payload.path);
    if (!out) throw new Error('missing output path');
    const image = await win.webContents.capturePage();
    fs.writeFileSync(out, image.toPNG());
    return { path: out };
  });
}

/* ---------------- 启动 ---------------- */
app.whenReady().then(async () => {
  store = new Store(path.join(app.getPath('userData'), 'config.json'));
  tunnel = new wg.TunnelManager({
    confDir: app.getPath('userData'),
    backend: wg.detectBackend(FORCE_MOCK),
    onLog: (level, code, params, fallback) => log(level, code, params, fallback),
  });
  log('info', 'app.start', { version: app.getVersion(), backend: tunnel.backend.labelCode, backendLabel: tunnel.backend.label }, 'IntraVPN {version} started · tunnel backend: {backendLabel}');

  registerIpc();
  createWindow();
  createTray();

  // 恢复上次的隧道状态
  if (store.get('token', '')) {
    try {
      await refreshDevices(true);
      if (await tunnel.isRunning()) {
        conn.status = 'connected';
        conn.since = Date.now();
        conn.deviceId = currentDevice() ? currentDevice().id : null;
        log('info', 'tunnel.restored', {}, 'Existing tunnel detected — connection restored');
      }
      push();
      if (settings().autoConnect && conn.status !== 'connected' && currentDevice() && getSecret(currentDevice().id)) {
        setTimeout(() => doConnect().catch((e) => log('error', 'tunnel.autoConnectFailed', { error: e.message }, 'Auto-connect failed: {error}')), 800);
      }
    } catch (err) {
      log('warn', 'session.restoreFailed', { error: err.message }, 'Failed to restore session: {error}');
      push();
    }
  }

  setInterval(tick, 5000);

  app.on('second-instance', () => showWindow());
});

app.on('activate', () => showWindow());

app.on('before-quit', () => {
  app.isQuitting = true;
});

app.on('window-all-closed', () => {
  if (!tray) app.quit();
});
