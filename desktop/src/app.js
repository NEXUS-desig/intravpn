/* IntraVPN 桌面客户端渲染进程（中英双语） */
(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = window.vpn;

  /* ================= i18n ================= */
  const I18N = {
    zh: {
      'login.tagline': '异地安全访问内网 · 桌面客户端',
      'login.server': '服务器地址', 'login.email': '邮箱', 'login.name': '姓名（选填）', 'login.password': '密码',
      'login.passwordPh': '至少 8 位', 'login.invite': '邀请码（如站点开启邀请制）',
      'login.submit': '登 录', 'login.submitRegister': '注册并登录', 'login.submitting': '登录中…', 'login.registering': '注册中…',
      'login.tip': '私钥仅在本机生成并加密保存，服务器只保存公钥。',
      'login.switchToRegister': '注册新账号', 'login.switchToLogin': '返回登录',
      'login.haveAccount': '已有账号？', 'login.noAccount': '还没有账号？',
      'login.needEmailPwd': '请填写邮箱和密码', 'login.pwdTooShort': '密码至少 8 位',
      'login.welcomeBack': '登录成功', 'login.registered': '注册成功',
      'login.operationFailed': '操作失败',
      'nav.section': '工作区', 'nav.connect': '连接', 'nav.devices': '设备', 'nav.logs': '日志', 'nav.settings': '设置', 'nav.logout': '退出登录',
      'confirm.logout': '当前正在连接中，退出登录会先断开连接，确定继续吗？',
      'signedOut': '已退出登录',
      'backend.windows': 'WireGuard for Windows', 'backend.linux': 'WireGuard (wg-quick)',
      'backend.mockForced': '模拟隧道（已强制）', 'backend.mockNoWin': '模拟隧道（未检测到 WireGuard for Windows）',
      'backend.mockNoLinux': '模拟隧道（未检测到 wireguard-tools）', 'backend.mockUnsupported': '模拟隧道（当前系统暂不支持真实隧道）',
      'badge.mockTitle': '模拟模式不会创建真实网络接口，仅用于界面演示；安装 WireGuard 后重启客户端即可切换为真实隧道',
      'connect.emptyTitle': '还没有绑定设备',
      'connect.emptyBody': '绑定后会在本机生成一对 WireGuard 密钥（私钥只保存在这台电脑），并把公钥登记到服务器，随后即可一键接入内网。',
      'connect.bindFirst': '绑定此电脑（{host}）',
      'connect.status.disconnected': '未连接', 'connect.status.connecting': '正在连接…', 'connect.status.connected': '已连接', 'connect.status.disconnecting': '正在断开…',
      'connect.sub.idle': '点击电源按钮，通过 WireGuard 加密接入内网',
      'connect.sub.connecting': '正在建立加密隧道，首次连接可能需要几秒钟',
      'connect.sub.connected': '已通过{backend}接入内网 · {mode}',
      'connect.sub.disconnecting': '请稍候',
      'connect.sub.failed': '上次连接失败：{error}',
      'mode.split': '仅内网网段', 'mode.full': '全局代理',
      'connect.noKeyWarn': '当前选中的设备不是在本机绑定的，本机没有它的私钥，无法连接。请在「设备」页重新绑定此电脑。',
      'connect.powerConnect': '点击连接', 'connect.powerDisconnect': '点击断开', 'connect.powerNoKey': '本机没有该设备的私钥',
      'stat.device': '当前设备', 'stat.duration': '连接时长', 'stat.traffic': '本次流量（网关统计）',
      'stat.since': '自 {time} 起', 'stat.notConnected': '尚未连接', 'stat.downUp': '下行 / 上行',
      'info.title': '连接信息', 'info.online': '网关在线', 'info.offline': '网关离线',
      'info.address': '内网地址', 'info.routing': '路由模式', 'info.routingSplit': '仅内网网段（分流）', 'info.routingFull': '全局代理（所有流量经网关）',
      'info.backend': '隧道后端', 'info.demo': '演示', 'info.server': '服务器', 'info.local': '本机',
      'devices.title': '我的设备（{n}）', 'devices.bind': '绑定此电脑',
      'devices.note': '私钥只保存在绑定它的那台电脑上（已用系统密钥加密存储）。在其它终端绑定的设备这里只能查看或解绑，不能直接连接。',
      'devices.tagCurrent': '当前使用', 'devices.tagHasKey': '本机可连接', 'devices.tagNoKey': '仅查看（密钥在其它终端）',
      'devices.online': '在线', 'devices.offline': '离线', 'devices.boundAt': '绑定于 {date}',
      'btn.setCurrent': '设为当前', 'btn.copyConfig': '复制配置', 'btn.exportConfig': '导出配置', 'btn.unbind': '解绑',
      'devices.emptyTitle': '还没有绑定设备', 'devices.emptyBody': '点击右上角「绑定此电脑」，生成密钥并接入内网。',
      'devices.bindAgainConfirm': '本机已经绑定过设备「{name}」，确定再绑定一台新设备吗？',
      'devices.boundToast': '绑定成功，已分配内网 IP {ip}',
      'devices.copiedToast': '配置已复制（包含私钥，请勿分享）',
      'devices.exportedToast': '配置已导出：{path}',
      'devices.unbindConfirm': '确定解绑设备「{name}」吗？解绑后该设备将立即失去内网访问权限。',
      'devices.unboundToast': '设备已解绑',
      'logs.title': '运行日志', 'logs.clear': '清空日志', 'logs.empty': '暂无日志',
      'settings.conn': '连接', 'settings.routing': '路由模式',
      'settings.splitTitle': '仅访问内网网段（推荐）',
      'settings.splitDesc': '只有发往内网网段（如 10.66.0.0/24）的流量走 VPN，其它上网流量保持直连，速度更快、不影响日常上网。',
      'settings.fullTitle': '全局代理',
      'settings.fullDesc': '所有流量都经过网关转发，适合需要隐藏真实出口 IP 或访问网关侧全部网络的场景。',
      'settings.routingNote': '当前已连接，修改路由模式后需要断开重连才会生效。',
      'settings.routingSaved': '路由模式已保存', 'settings.routingSavedReconnect': '已保存，断开重连后生效',
      'settings.autoConnect': '启动后自动连接', 'settings.autoConnectDesc': '打开客户端并登录后，自动使用当前设备建立隧道',
      'settings.autoConnectOn': '已开启启动后自动连接', 'settings.autoConnectOff': '已关闭启动后自动连接',
      'settings.general': '通用',
      'settings.autoStart': '开机自启', 'settings.autoStartDesc': '登录系统后自动在后台启动客户端并最小化到托盘',
      'settings.autoStartOn': '已开启开机自启', 'settings.autoStartOff': '已关闭开机自启',
      'settings.server': '服务器地址', 'settings.openAdmin': '打开管理后台',
      'settings.account': '账号', 'settings.language': '语言', 'settings.languageDesc': '界面显示语言',
      'settings.about': '关于', 'about.version': '客户端版本', 'about.backend': '隧道后端', 'about.platform': '运行平台',
      'about.privacy': '隐私说明', 'about.privacyText': 'WireGuard 私钥仅在本机生成并以系统加密方式保存在本地配置文件中，不会上传到服务器。',
      'about.mockNote': '（不会创建真实网络接口，仅用于演示）',
      'err.badServer': '服务器地址需以 http:// 或 https:// 开头',
      'err.network': '无法连接服务器，请检查服务器地址与网络', 'err.timeout': '请求超时，请重试',
      'err.noDevice': '还没有绑定设备，请先在「设备」页绑定当前电脑',
      'err.noKey': '本机没有该设备的私钥，请在当前电脑上重新绑定设备',
      'err.switchWhileConnected': '请先断开当前连接再切换设备', 'err.deviceNotFound': '设备不存在', 'err.notLoggedIn': '请先登录',
      'err.sessionExpired': '登录已过期，请重新登录', 'err.tunnelFailed': '建立隧道失败',
      'tunnel.installFailed': '安装隧道服务失败（可能取消了管理员授权）',
      'tunnel.notRunning': '隧道服务未能启动，请查看 WireGuard 日志',
      'tunnel.linuxFailed': 'wg-quick 启动失败', 'tunnel.removeFailed': '卸载隧道服务失败', 'tunnel.unsupported': '不支持的隧道后端',
      'log.app.start': 'IntraVPN {version} 启动 · 隧道后端：{backend}',
      'log.tunnel.mockUp': '模拟隧道已建立（未调用真实 WireGuard）',
      'log.tray.unavailable': '系统托盘不可用：{error}',
      'log.auth.loginOk': '登录成功：{email}', 'log.auth.registered': '注册并登录成功：{email}',
      'log.auth.logout': '已退出登录', 'log.auth.expired': '登录已过期，请重新登录',
      'log.device.bound': '设备已绑定：{name}（内网 IP {ip}）', 'log.device.unbound': '设备已解绑',
      'log.tunnel.connected': '已连接：{name} · {endpoint} · {mode}',
      'log.tunnel.connectFailed': '连接失败：{error}', 'log.tunnel.autoConnectFailed': '自动连接失败：{error}',
      'log.tunnel.disconnected': '已断开连接', 'log.tunnel.disconnectWarn': '断开时出现问题：{error}',
      'log.tunnel.detectedDown': '检测到隧道已断开', 'log.tunnel.restored': '检测到已有隧道在运行，已恢复连接状态',
      'log.config.copied': '已复制 WireGuard 配置到剪贴板（含私钥，请勿泄露）',
      'log.config.exported': '配置已导出：{path}（含私钥，请妥善保管）',
      'log.settings.autoStartFailed': '设置开机自启失败：{error}',
      'log.settings.routingChanged': '路由模式已修改，重连后生效',
      'log.session.restoreFailed': '恢复会话失败：{error}',
    },
    en: {
      'login.tagline': 'Secure remote access to your intranet · Desktop',
      'login.server': 'Server address', 'login.email': 'Email', 'login.name': 'Name (optional)', 'login.password': 'Password',
      'login.passwordPh': 'At least 8 characters', 'login.invite': 'Invite code (if required by the server)',
      'login.submit': 'Sign in', 'login.submitRegister': 'Create account', 'login.submitting': 'Signing in…', 'login.registering': 'Creating account…',
      'login.tip': 'Private keys are generated and encrypted on this device. The server only stores public keys.',
      'login.switchToRegister': 'Create an account', 'login.switchToLogin': 'Back to sign in',
      'login.haveAccount': 'Already have an account?', 'login.noAccount': "Don't have an account?",
      'login.needEmailPwd': 'Please enter your email and password', 'login.pwdTooShort': 'Password must be at least 8 characters',
      'login.welcomeBack': 'Signed in', 'login.registered': 'Account created',
      'login.operationFailed': 'Operation failed',
      'nav.section': 'Workspace', 'nav.connect': 'Connect', 'nav.devices': 'Devices', 'nav.logs': 'Logs', 'nav.settings': 'Settings', 'nav.logout': 'Sign out',
      'confirm.logout': 'You are connected. Signing out will disconnect first. Continue?',
      'signedOut': 'Signed out',
      'backend.windows': 'WireGuard for Windows', 'backend.linux': 'WireGuard (wg-quick)',
      'backend.mockForced': 'Mock tunnel (forced)', 'backend.mockNoWin': 'Mock tunnel (WireGuard for Windows not found)',
      'backend.mockNoLinux': 'Mock tunnel (wireguard-tools not found)', 'backend.mockUnsupported': 'Mock tunnel (platform not supported)',
      'badge.mockTitle': 'Mock mode does not create a real network interface — it is for UI demos only. Install WireGuard and restart to use a real tunnel.',
      'connect.emptyTitle': 'No device bound yet',
      'connect.emptyBody': 'Binding generates a WireGuard key pair on this computer (the private key never leaves it), registers the public key with the server, and lets you connect with one click.',
      'connect.bindFirst': 'Bind this computer ({host})',
      'connect.status.disconnected': 'Disconnected', 'connect.status.connecting': 'Connecting…', 'connect.status.connected': 'Connected', 'connect.status.disconnecting': 'Disconnecting…',
      'connect.sub.idle': 'Press the power button to connect securely over WireGuard',
      'connect.sub.connecting': 'Establishing the encrypted tunnel — the first connection may take a few seconds',
      'connect.sub.connected': 'Connected via {backend} · {mode}',
      'connect.sub.disconnecting': 'Please wait',
      'connect.sub.failed': 'Last connection failed: {error}',
      'mode.split': 'split tunnel', 'mode.full': 'full tunnel',
      'connect.noKeyWarn': 'The selected device was bound on another computer, so its private key is not available here. Bind this computer again on the Devices page.',
      'connect.powerConnect': 'Click to connect', 'connect.powerDisconnect': 'Click to disconnect', 'connect.powerNoKey': 'Private key not available on this computer',
      'stat.device': 'Current device', 'stat.duration': 'Duration', 'stat.traffic': 'Traffic (gateway stats)',
      'stat.since': 'Since {time}', 'stat.notConnected': 'Not connected', 'stat.downUp': 'Download / Upload',
      'info.title': 'Connection details', 'info.online': 'Gateway online', 'info.offline': 'Gateway offline',
      'info.address': 'VPN address', 'info.routing': 'Routing', 'info.routingSplit': 'Split tunnel (intranet only)', 'info.routingFull': 'Full tunnel (all traffic via gateway)',
      'info.backend': 'Tunnel backend', 'info.demo': 'demo', 'info.server': 'Server', 'info.local': 'This computer',
      'devices.title': 'My devices ({n})', 'devices.bind': 'Bind this computer',
      'devices.note': 'Private keys stay on the computer that bound the device (encrypted with the OS keychain). Devices bound on other machines can only be viewed or unbound here.',
      'devices.tagCurrent': 'In use', 'devices.tagHasKey': 'Ready on this computer', 'devices.tagNoKey': 'View only (key on another device)',
      'devices.online': 'Online', 'devices.offline': 'Offline', 'devices.boundAt': 'Bound {date}',
      'btn.setCurrent': 'Use this device', 'btn.copyConfig': 'Copy config', 'btn.exportConfig': 'Export config', 'btn.unbind': 'Unbind',
      'devices.emptyTitle': 'No devices yet', 'devices.emptyBody': 'Click “Bind this computer” in the top-right corner to generate keys and connect.',
      'devices.bindAgainConfirm': 'This computer already has a bound device “{name}”. Bind another one anyway?',
      'devices.boundToast': 'Bound successfully — VPN IP {ip} assigned',
      'devices.copiedToast': 'Config copied (contains the private key — do not share)',
      'devices.exportedToast': 'Config exported: {path}',
      'devices.unbindConfirm': 'Unbind “{name}”? It will lose intranet access immediately.',
      'devices.unboundToast': 'Device unbound',
      'logs.title': 'Activity log', 'logs.clear': 'Clear log', 'logs.empty': 'No log entries yet',
      'settings.conn': 'Connection', 'settings.routing': 'Routing mode',
      'settings.splitTitle': 'Intranet only (recommended)',
      'settings.splitDesc': 'Only traffic to the intranet subnet (e.g. 10.66.0.0/24) goes through the VPN. Everything else stays direct — faster and less intrusive.',
      'settings.fullTitle': 'Full tunnel',
      'settings.fullDesc': 'All traffic is routed through the gateway — useful to hide your real egress IP or reach every network behind the gateway.',
      'settings.routingNote': 'You are connected — reconnect for the new routing mode to take effect.',
      'settings.routingSaved': 'Routing mode saved', 'settings.routingSavedReconnect': 'Saved — reconnect to apply',
      'settings.autoConnect': 'Auto-connect on start', 'settings.autoConnectDesc': 'Connect automatically with the current device after the app starts and you are signed in',
      'settings.autoConnectOn': 'Auto-connect enabled', 'settings.autoConnectOff': 'Auto-connect disabled',
      'settings.general': 'General',
      'settings.autoStart': 'Launch at login', 'settings.autoStartDesc': 'Start in the background (minimized to tray) after you sign in to the system',
      'settings.autoStartOn': 'Launch at login enabled', 'settings.autoStartOff': 'Launch at login disabled',
      'settings.server': 'Server address', 'settings.openAdmin': 'Open admin console',
      'settings.account': 'Account', 'settings.language': 'Language', 'settings.languageDesc': 'Interface language',
      'settings.about': 'About', 'about.version': 'Client version', 'about.backend': 'Tunnel backend', 'about.platform': 'Platform',
      'about.privacy': 'Privacy', 'about.privacyText': 'WireGuard private keys are generated on this device and stored locally, encrypted by the OS. They are never uploaded.',
      'about.mockNote': '(does not create a real network interface — for demos only)',
      'err.badServer': 'Server address must start with http:// or https://',
      'err.network': 'Cannot reach the server. Check the server address and network.', 'err.timeout': 'Request timed out. Please try again.',
      'err.noDevice': 'No device bound yet. Bind this computer on the Devices page first.',
      'err.noKey': 'This device’s private key is not on this computer. Bind this computer again.',
      'err.switchWhileConnected': 'Disconnect before switching devices', 'err.deviceNotFound': 'Device not found', 'err.notLoggedIn': 'Please sign in first',
      'err.sessionExpired': 'Session expired. Please sign in again.', 'err.tunnelFailed': 'Failed to establish the tunnel',
      'tunnel.installFailed': 'Installing the tunnel service failed (administrator authorization may have been cancelled)',
      'tunnel.notRunning': 'The tunnel service did not start. Check the WireGuard log.',
      'tunnel.linuxFailed': 'wg-quick up failed', 'tunnel.removeFailed': 'Removing the tunnel service failed', 'tunnel.unsupported': 'Unsupported tunnel backend',
      'log.app.start': 'IntraVPN {version} started · tunnel backend: {backend}',
      'log.tunnel.mockUp': 'Mock tunnel established (WireGuard was not invoked)',
      'log.tray.unavailable': 'System tray unavailable: {error}',
      'log.auth.loginOk': 'Signed in as {email}', 'log.auth.registered': 'Registered and signed in as {email}',
      'log.auth.logout': 'Signed out', 'log.auth.expired': 'Session expired — please sign in again',
      'log.device.bound': 'Device bound: {name} (VPN IP {ip})', 'log.device.unbound': 'Device unbound',
      'log.tunnel.connected': 'Connected: {name} · {endpoint} · {mode}',
      'log.tunnel.connectFailed': 'Connection failed: {error}', 'log.tunnel.autoConnectFailed': 'Auto-connect failed: {error}',
      'log.tunnel.disconnected': 'Disconnected', 'log.tunnel.disconnectWarn': 'Issue while disconnecting: {error}',
      'log.tunnel.detectedDown': 'Tunnel went down', 'log.tunnel.restored': 'Existing tunnel detected — connection restored',
      'log.config.copied': 'WireGuard config copied to clipboard (contains the private key — keep it secret)',
      'log.config.exported': 'Config exported: {path} (contains the private key — keep it safe)',
      'log.settings.autoStartFailed': 'Failed to change auto-start: {error}',
      'log.settings.routingChanged': 'Routing mode changed — reconnect to apply',
      'log.session.restoreFailed': 'Failed to restore session: {error}',
    },
  };

  const LANG_KEY = 'ivpn_lang';
  let lang = localStorage.getItem(LANG_KEY) || '';
  if (lang !== 'zh' && lang !== 'en') lang = '';

  function t(key, vars) {
    const dict = I18N[lang] || I18N.zh;
    let s = dict[key];
    if (s === undefined) s = I18N.zh[key] !== undefined ? I18N.zh[key] : key;
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? '' : String(vars[k])));
  }

  /** 把主进程返回的 { code, error } 翻译为当前语言，未知 code 时回退原始文案。 */
  function errText(res) {
    const code = res && res.code;
    if (code && (I18N[lang]?.[code] !== undefined || I18N.zh[code] !== undefined)) return t(code);
    return (res && res.error) || t('login.operationFailed');
  }

  function logText(entry) {
    if (!entry.code) return entry.msg || '';
    const key = `log.${entry.code}`;
    const params = Object.assign({}, entry.params || {});
    if (entry.code === 'tunnel.connected') {
      params.mode = params.mode === 'full' ? t('mode.full') : `${t('mode.split')} ${params.ips || ''}`.trim();
    }
    if (entry.code === 'app.start') {
      params.backend = t(params.backend || 'backend.mockUnsupported');
    }
    if (I18N[lang]?.[key] !== undefined || I18N.zh[key] !== undefined) return t(key, params);
    return entry.msg || '';
  }

  /* ================= 状态 ================= */
  const PLATFORM_LABEL = { win32: 'Windows', linux: 'Linux', darwin: 'macOS', android: 'Android' };
  const TAB_KEYS = { connect: 'nav.connect', devices: 'nav.devices', logs: 'nav.logs', settings: 'nav.settings' };

  let S = null;
  let tab = 'connect';
  let authMode = 'login';
  let busy = false;

  /* ---------- 工具 ---------- */
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return `${n} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let v = n / 1024, i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
  }

  function fmtDuration(ms) {
    if (!ms || ms < 0) return '00:00:00';
    const s = Math.floor(ms / 1000);
    const h = String(Math.floor(s / 3600)).padStart(2, '0');
    const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${h}:${m}:${ss}`;
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return esc(iso);
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function fmtClock(ts) {
    const d = new Date(ts);
    const p = (x) => String(x).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  let toastTimer = null;
  function toast(msg, isErr = false) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = `toast${isErr ? ' err' : ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  /* ---------- 静态文案与语言切换 ---------- */
  function applyStatic() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    document.querySelectorAll('[data-lang-switch] button').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
    applyAuthModeTexts();
  }

  function setLang(next) {
    if (next !== 'zh' && next !== 'en') return;
    lang = next;
    localStorage.setItem(LANG_KEY, lang);
    api.setLang({ lang });
    applyStatic();
    render();
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lang-switch] button');
    if (!btn || btn.dataset.lang === lang) return;
    setLang(btn.dataset.lang);
  });

  /* ---------- 登录 ---------- */
  const loginForm = $('#login-form');
  $('#f-server').value = 'http://127.0.0.1:8000';

  function applyAuthModeTexts() {
    const isReg = authMode === 'register';
    $('#f-name-wrap').style.display = isReg ? '' : 'none';
    $('#f-invite-wrap').style.display = isReg ? '' : 'none';
    $('#login-submit').textContent = t(isReg ? 'login.submitRegister' : 'login.submit');
    $('#switch-text').textContent = t(isReg ? 'login.haveAccount' : 'login.noAccount');
    $('#switch-mode').textContent = t(isReg ? 'login.switchToLogin' : 'login.switchToRegister');
    $('#f-invite').placeholder = lang === 'zh' ? '8 位邀请码' : '8-character code';
  }

  function setAuthMode(mode) {
    authMode = mode;
    $('#login-error').textContent = '';
    applyAuthModeTexts();
  }

  $('#switch-mode').addEventListener('click', (e) => {
    e.preventDefault();
    setAuthMode(authMode === 'login' ? 'register' : 'login');
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('#login-error');
    errEl.textContent = '';
    const serverUrl = $('#f-server').value.trim() || 'http://127.0.0.1:8000';
    const email = $('#f-email').value.trim();
    const password = $('#f-password').value;
    if (!email || !password) { errEl.textContent = t('login.needEmailPwd'); return; }
    if (authMode === 'register' && password.length < 8) { errEl.textContent = t('login.pwdTooShort'); return; }
    const btn = $('#login-submit');
    btn.disabled = true;
    btn.textContent = t(authMode === 'register' ? 'login.registering' : 'login.submitting');
    try {
      const res = authMode === 'login'
        ? await api.login({ serverUrl, email, password })
        : await api.register({ serverUrl, email, password, name: $('#f-name').value.trim(), inviteCode: $('#f-invite').value.trim() });
      if (!res.ok) {
        errEl.textContent = errText(res);
        return;
      }
      toast(t(authMode === 'login' ? 'login.welcomeBack' : 'login.registered'));
      $('#f-password').value = '';
    } finally {
      btn.disabled = false;
      applyAuthModeTexts();
    }
  });

  $('#logout-btn').addEventListener('click', async () => {
    if (S && S.connection.status === 'connected' && !window.confirm(t('confirm.logout'))) return;
    const res = await api.logout();
    if (!res.ok) toast(errText(res), true);
  });

  /* ---------- 导航 ---------- */
  $('#nav').addEventListener('click', (e) => {
    const a = e.target.closest('a[data-tab]');
    if (!a) return;
    e.preventDefault();
    tab = a.dataset.tab;
    render();
  });

  /* ---------- 主渲染 ---------- */
  function render() {
    if (!S) return;
    if (!S.loggedIn) {
      $('#app').classList.add('hidden');
      $('#login').classList.remove('hidden');
      applyStatic();
      return;
    }
    $('#login').classList.add('hidden');
    $('#app').classList.remove('hidden');

    const u = S.user || {};
    const initial = (u.name || u.email || '?').slice(0, 1).toUpperCase();
    $('#side-me').innerHTML = `<div class="avatar">${esc(initial)}</div><div class="info"><b>${esc(u.name || u.email || '')}</b><span>${esc(u.email || '')}</span></div>`;

    const badge = $('#tunnel-badge');
    badge.textContent = t(S.tunnel.labelCode || 'backend.mockUnsupported');
    if (S.tunnel.isMock) {
      badge.className = 'badge warn';
      badge.title = t('badge.mockTitle');
    } else {
      badge.className = 'badge';
      badge.title = '';
    }

    document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
    $('#page-title').textContent = t(TAB_KEYS[tab]);

    const page = $('#page');
    const scrollTop = page.scrollTop;
    page.onclick = null;
    if (tab === 'connect') renderConnect(page);
    else if (tab === 'devices') renderDevices(page);
    else if (tab === 'logs') renderLogs(page);
    else renderSettings(page);
    if (tab !== 'logs') page.scrollTop = scrollTop;
  }

  function currentDevice() {
    return S.devices.find((d) => d.id === S.currentDeviceId) || null;
  }

  /* ---------- 连接页 ---------- */
  function powerSvg() {
    return '<svg viewBox="0 0 24 24"><path d="M12 2.5v10"/><path d="M18.3 6.7a8.6 8.6 0 1 1-12.6 0"/></svg>';
  }

  function renderConnect(page) {
    const dev = currentDevice();
    const c = S.connection;

    if (!dev) {
      page.innerHTML = `
        <div class="card">
          <div class="empty-box">
            <div class="icon"><svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/></svg></div>
            <h4>${esc(t('connect.emptyTitle'))}</h4>
            <p>${esc(t('connect.emptyBody'))}</p>
            <button class="btn primary" id="bind-first">${esc(t('connect.bindFirst', { host: S.hostname || '' }))}</button>
          </div>
        </div>`;
      $('#bind-first').onclick = bindCurrentPc;
      return;
    }

    const status = c.status;
    const cls = status === 'connected' ? ' connected' : status === 'connecting' || status === 'disconnecting' ? ' connecting' : '';
    let title = t('connect.status.disconnected');
    let sub = t('connect.sub.idle');
    let subErr = false;
    const routingKey = S.settings.routing === 'full' ? 'mode.full' : 'mode.split';
    if (status === 'connecting') { title = t('connect.status.connecting'); sub = t('connect.sub.connecting'); }
    if (status === 'connected') {
      title = t('connect.status.connected');
      sub = t('connect.sub.connected', { backend: t(S.tunnel.labelCode || 'backend.mockUnsupported'), mode: t(routingKey) });
    }
    if (status === 'disconnecting') { title = t('connect.status.disconnecting'); sub = t('connect.sub.disconnecting'); }
    if (status === 'disconnected' && (c.error || c.errorCode)) {
      sub = t('connect.sub.failed', { error: errText({ code: c.errorCode, error: c.error }) });
      subErr = true;
    }

    const routingText = t(S.settings.routing === 'full' ? 'info.routingFull' : 'info.routingSplit');
    const since = status === 'connected' && c.since ? fmtDuration(Date.now() - c.since) : '00:00:00';
    const powerTitle = dev.hasKey ? t(status === 'connected' ? 'connect.powerDisconnect' : 'connect.powerConnect') : t('connect.powerNoKey');

    page.innerHTML = `
      <div class="connect-hero${cls}">
        <div class="power-wrap">
          <div class="power-ring"></div>
          <button class="power-btn" id="power-btn" ${busy || !dev.hasKey ? 'disabled' : ''} title="${esc(powerTitle)}">${powerSvg()}</button>
        </div>
        <h3 class="hero-status">${esc(title)}</h3>
        <p class="hero-sub${subErr ? ' error' : ''}">${esc(sub)}</p>
        ${!dev.hasKey ? `<p class="hero-sub error" style="margin-top:8px">${esc(t('connect.noKeyWarn'))}</p>` : ''}
      </div>

      <div class="stats">
        <div class="stat">
          <div class="label">${esc(t('stat.device'))}</div>
          <div class="value">${esc(dev.name)}</div>
          <div class="sub">${esc(PLATFORM_LABEL[dev.platform] || dev.platform)} · <span class="mono">${esc(dev.ip)}</span></div>
        </div>
        <div class="stat">
          <div class="label">${esc(t('stat.duration'))}</div>
          <div class="value mono" id="duration" style="font-size:18px">${since}</div>
          <div class="sub">${status === 'connected' && c.since ? esc(t('stat.since', { time: fmtClock(c.since) })) : esc(t('stat.notConnected'))}</div>
        </div>
        <div class="stat">
          <div class="label">${esc(t('stat.traffic'))}</div>
          <div class="value traffic"><span class="down" id="rx">${fmtBytes(dev.rx)}</span><span class="up" id="tx">${fmtBytes(dev.tx)}</span></div>
          <div class="sub">${esc(t('stat.downUp'))}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>${esc(t('info.title'))}</h3><span class="hint">${dev.online || status === 'connected' ? `<span class="tag green">${esc(t('info.online'))}</span>` : `<span class="tag">${esc(t('info.offline'))}</span>`}</span></div>
        <div class="card-body">
          <div class="kv">
            <div class="k">${esc(t('info.address'))}</div><div class="v mono">${esc(dev.ip)}/32</div>
            <div class="k">${esc(t('info.routing'))}</div><div class="v">${esc(routingText)}</div>
            <div class="k">${esc(t('info.backend'))}</div><div class="v">${esc(t(S.tunnel.labelCode || 'backend.mockUnsupported'))}${S.tunnel.isMock ? ` <span class="tag amber">${esc(t('info.demo'))}</span>` : ''}</div>
            <div class="k">${esc(t('info.server'))}</div><div class="v mono">${esc(S.serverUrl)}</div>
            <div class="k">${esc(t('info.local'))}</div><div class="v">${esc(S.hostname)} · ${esc(PLATFORM_LABEL[S.platform] || S.platform)}</div>
          </div>
        </div>
      </div>`;

    $('#power-btn').onclick = onPower;
  }

  async function onPower() {
    if (busy) return;
    busy = true;
    try {
      const res = S.connection.status === 'connected' ? await api.disconnect() : await api.connect();
      if (!res.ok) toast(errText(res), true);
    } finally {
      busy = false;
      render();
    }
  }

  async function bindCurrentPc() {
    const existing = S.devices.find((d) => d.name === S.hostname && d.hasKey);
    if (existing && !window.confirm(t('devices.bindAgainConfirm', { name: existing.name }))) return;
    const res = await api.bindDevice({ name: S.hostname });
    if (!res.ok) { toast(errText(res), true); return; }
    toast(t('devices.boundToast', { ip: res.device.ip }));
    tab = 'connect';
    render();
  }

  /* ---------- 设备页 ---------- */
  function platformIcon(platform) {
    if (platform === 'android') return '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg>';
    return '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/></svg>';
  }

  function renderDevices(page) {
    const items = S.devices;
    const listHtml = items.length ? items.map((d) => {
      const isCur = d.id === S.currentDeviceId;
      return `
        <div class="device-item${isCur ? ' current' : ''}">
          <div class="device-ico">${platformIcon(d.platform)}</div>
          <div class="device-info">
            <div class="device-name">
              ${esc(d.name)}
              ${isCur ? `<span class="tag blue">${esc(t('devices.tagCurrent'))}</span>` : ''}
              ${d.hasKey ? `<span class="tag green">${esc(t('devices.tagHasKey'))}</span>` : `<span class="tag amber">${esc(t('devices.tagNoKey'))}</span>`}
            </div>
            <div class="device-meta">
              <span><span class="dot ${d.online ? 'on' : ''}"></span>${esc(d.online ? t('devices.online') : t('devices.offline'))}</span>
              <span>${esc(PLATFORM_LABEL[d.platform] || d.platform)}</span>
              <span class="mono">${esc(d.ip)}</span>
              <span>${esc(t('devices.boundAt', { date: fmtTime(d.created_at) }))}</span>
              <span>↓ ${fmtBytes(d.rx)} · ↑ ${fmtBytes(d.tx)}</span>
            </div>
          </div>
          <div class="device-actions">
            ${!isCur ? `<button class="btn ghost small" data-act="select" data-id="${d.id}">${esc(t('btn.setCurrent'))}</button>` : ''}
            ${d.hasKey ? `<button class="btn ghost small" data-act="copy" data-id="${d.id}">${esc(t('btn.copyConfig'))}</button>
            <button class="btn ghost small" data-act="export" data-id="${d.id}">${esc(t('btn.exportConfig'))}</button>` : ''}
            <button class="btn danger small" data-act="remove" data-id="${d.id}" data-name="${esc(d.name)}">${esc(t('btn.unbind'))}</button>
          </div>
        </div>`;
    }).join('') : `<div class="empty-box"><h4>${esc(t('devices.emptyTitle'))}</h4><p>${esc(t('devices.emptyBody'))}</p></div>`;

    page.innerHTML = `
      <div class="card">
        <div class="card-head">
          <h3>${esc(t('devices.title', { n: items.length }))}</h3>
          <button class="btn primary small" id="bind-btn">${esc(t('devices.bind'))}</button>
        </div>
        <div class="card-body">
          <p class="muted small" style="margin:0 0 12px;line-height:1.7">${esc(t('devices.note'))}</p>
          <div class="device-list">${listHtml}</div>
        </div>
      </div>`;

    $('#bind-btn').onclick = bindCurrentPc;
    page.onclick = async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const { act, id, name } = btn.dataset;
      if (act === 'select') {
        const res = await api.selectDevice(id);
        if (!res.ok) toast(errText(res), true);
      } else if (act === 'copy') {
        const res = await api.copyConfig({ id });
        toast(res.ok ? t('devices.copiedToast') : errText(res), !res.ok);
      } else if (act === 'export') {
        const res = await api.exportConfig({ id });
        if (res.ok && res.path) toast(t('devices.exportedToast', { path: res.path }));
        else if (res.ok) { /* 用户取消 */ } else toast(errText(res), true);
      } else if (act === 'remove') {
        if (!window.confirm(t('devices.unbindConfirm', { name }))) return;
        const res = await api.removeDevice(id);
        if (!res.ok) toast(errText(res), true); else toast(t('devices.unboundToast'));
      }
    };
  }

  /* ---------- 日志页 ---------- */
  function renderLogs(page) {
    const lines = S.logs.length ? S.logs.map((l) => `
      <div class="log-line ${esc(l.level)}">
        <span class="log-time">${fmtClock(l.t)}</span>
        <span class="log-msg">${esc(logText(l))}</span>
      </div>`).join('') : `<div class="muted small" style="padding:22px 0;text-align:center">${esc(t('logs.empty'))}</div>`;

    page.innerHTML = `
      <div class="card">
        <div class="card-head">
          <h3>${esc(t('logs.title'))}</h3>
          <button class="btn ghost small" id="clear-logs">${esc(t('logs.clear'))}</button>
        </div>
        <div class="card-body"><div class="log-list" id="log-list">${lines}</div></div>
      </div>`;
    $('#clear-logs').onclick = async () => { await api.clearLogs(); };
    const box = $('#log-list');
    if (box) box.scrollIntoView({ block: 'end' });
  }

  /* ---------- 设置页 ---------- */
  function renderSettings(page) {
    const st = S.settings;
    page.innerHTML = `
      <div class="card">
        <div class="card-head"><h3>${esc(t('settings.conn'))}</h3></div>
        <div class="card-body">
          <div class="setting-row" style="display:block">
            <div class="t" style="margin-bottom:10px">${esc(t('settings.routing'))}</div>
            <div class="route-options">
              <div class="route-opt${st.routing === 'split' ? ' active' : ''}" data-routing="split">
                <div class="rt"><span class="radio"></span>${esc(t('settings.splitTitle'))}</div>
                <div class="rd">${esc(t('settings.splitDesc'))}</div>
              </div>
              <div class="route-opt${st.routing === 'full' ? ' active' : ''}" data-routing="full">
                <div class="rt"><span class="radio"></span>${esc(t('settings.fullTitle'))}</div>
                <div class="rd">${esc(t('settings.fullDesc'))}</div>
              </div>
            </div>
            ${S.connection.status === 'connected' ? `<div class="muted small" style="margin-top:10px">${esc(t('settings.routingNote'))}</div>` : ''}
          </div>
          <div class="setting-row">
            <div><div class="t">${esc(t('settings.autoConnect'))}</div><div class="d">${esc(t('settings.autoConnectDesc'))}</div></div>
            <label class="switch"><input type="checkbox" id="set-auto-connect" ${st.autoConnect ? 'checked' : ''}><span></span></label>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>${esc(t('settings.general'))}</h3></div>
        <div class="card-body">
          <div class="setting-row">
            <div><div class="t">${esc(t('settings.language'))}</div><div class="d">${esc(t('settings.languageDesc'))}</div></div>
            <div class="lang-switch" data-lang-switch>
              <button type="button" data-lang="zh" class="${lang === 'zh' ? 'active' : ''}">中文</button>
              <button type="button" data-lang="en" class="${lang === 'en' ? 'active' : ''}">English</button>
            </div>
          </div>
          <div class="setting-row">
            <div><div class="t">${esc(t('settings.autoStart'))}</div><div class="d">${esc(t('settings.autoStartDesc'))}</div></div>
            <label class="switch"><input type="checkbox" id="set-auto-start" ${st.autoStart ? 'checked' : ''}><span></span></label>
          </div>
          <div class="setting-row">
            <div><div class="t">${esc(t('settings.server'))}</div><div class="d mono">${esc(S.serverUrl)}</div></div>
            <button class="btn ghost small" id="open-admin">${esc(t('settings.openAdmin'))}</button>
          </div>
          <div class="setting-row">
            <div><div class="t">${esc(t('settings.account'))}</div><div class="d">${esc((S.user && S.user.email) || '')}</div></div>
            <button class="btn ghost small" id="logout-btn2">${esc(t('nav.logout'))}</button>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>${esc(t('settings.about'))}</h3></div>
        <div class="card-body">
          <div class="kv">
            <div class="k">${esc(t('about.version'))}</div><div class="v">IntraVPN ${esc(S.version)}</div>
            <div class="k">${esc(t('about.backend'))}</div><div class="v">${esc(t(S.tunnel.labelCode || 'backend.mockUnsupported'))}${S.tunnel.isMock ? ' ' + esc(t('about.mockNote')) : ''}</div>
            <div class="k">${esc(t('about.platform'))}</div><div class="v">${esc(PLATFORM_LABEL[S.platform] || S.platform)} · ${esc(S.hostname)}</div>
            <div class="k">${esc(t('about.privacy'))}</div><div class="v muted">${esc(t('about.privacyText'))}</div>
          </div>
        </div>
      </div>`;

    page.querySelectorAll('.route-opt').forEach((el) => {
      el.onclick = async () => {
        const res = await api.updateSettings({ routing: el.dataset.routing });
        if (!res.ok) { toast(errText(res), true); return; }
        toast(S.connection.status === 'connected' ? t('settings.routingSavedReconnect') : t('settings.routingSaved'));
      };
    });
    $('#set-auto-connect').onchange = async (e) => {
      const res = await api.updateSettings({ autoConnect: e.target.checked });
      if (!res.ok) toast(errText(res), true); else toast(t(e.target.checked ? 'settings.autoConnectOn' : 'settings.autoConnectOff'));
    };
    $('#set-auto-start').onchange = async (e) => {
      const res = await api.updateSettings({ autoStart: e.target.checked });
      if (!res.ok) toast(errText(res), true); else toast(t(e.target.checked ? 'settings.autoStartOn' : 'settings.autoStartOff'));
    };
    $('#open-admin').onclick = () => api.openServer();
    $('#logout-btn2').onclick = () => $('#logout-btn').click();
  }

  /* ---------- 状态同步 ---------- */
  function applyInitialLang(state) {
    if (lang) return;
    const loc = String(state.locale || 'zh').toLowerCase();
    lang = loc.startsWith('zh') ? 'zh' : 'en';
    api.setLang({ lang });
  }

  api.onState((state) => {
    S = state;
    applyInitialLang(state);
    applyStatic();
    render();
  });

  api.getState().then((res) => {
    if (!res.ok) return;
    S = res.state;
    applyInitialLang(S);
    if (!S.loggedIn && S.serverUrl) $('#f-server').value = S.serverUrl;
    applyStatic();
    render();
  });

  // 连接时长每秒刷新
  setInterval(() => {
    if (!S || S.connection.status !== 'connected' || !S.connection.since) return;
    const el = $('#duration');
    if (el) el.textContent = fmtDuration(Date.now() - S.connection.since);
  }, 1000);
})();
