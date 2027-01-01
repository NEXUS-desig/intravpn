/* IntraVPN 管理后台前端（无框架单页应用 · 中英双语） */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ================= i18n ================= */
  const I18N = {
    zh: {
      'app.title': 'IntraVPN 管理后台',
      'app.subtitle': '异地内网访问 · 管理后台',
      'nav.section': '管理',
      'nav.overview': '概览', 'nav.users': '用户管理', 'nav.devices': '设备与节点', 'nav.server': '网关配置',
      'nav.invites': '邀请码', 'nav.audit': '审计日志', 'nav.logout': '退出登录',
      'login.email': '管理员邮箱', 'login.password': '密码', 'login.submit': '登 录', 'login.passwordPh': '请输入密码',
      'login.tip': '默认管理员账号由部署时的环境变量决定，首次登录后请及时修改密码。',
      'login.notAdmin': '该账号不是管理员，无法登录管理后台', 'login.success': '登录成功',
      'common.loading': '加载中…', 'common.loadFailed': '加载失败：{msg}', 'common.cancel': '取消',
      'common.confirm': '确定', 'common.copied': '已复制：{code}', 'common.none': '—',
      'pill.mock': '模拟网关', 'pill.error': '网关异常', 'pill.ok': 'WireGuard · {driver}',
      'stat.users': '用户总数', 'stat.usersSub': '活跃 {n} 人',
      'stat.online': '在线设备', 'stat.onlineSub': '最近 3 分钟内有握手',
      'stat.rx': '累计下行流量', 'stat.rxSub': '网关 → 客户端',
      'stat.tx': '累计上行流量', 'stat.txSub': '客户端 → 网关 · 合计 {total}',
      'stat.deviceUnit': '台',
      'ov.top': '设备流量排行', 'ov.topHint': '数据来源：{src}', 'src.mock': '模拟驱动', 'src.kernel': 'WireGuard 内核统计',
      'th.device': '设备', 'th.user': '用户', 'th.platform': '平台', 'th.ip': '内网 IP', 'th.down': '下行', 'th.up': '上行',
      'ov.empty': '还没有设备接入，去用户端登录并绑定第一台设备吧',
      'ov.gateway': '网关状态', 'ov.ok': '正常', 'ov.bad': '异常',
      'kv.name': '网关名称', 'kv.endpoint': '对外地址', 'kv.pubkey': '服务端公钥', 'kv.subnet': '内网网段',
      'kv.iface': '接口 / 驱动', 'kv.status': '状态说明',
      'kv.defaultName': '默认网关', 'kv.mockMsg': '模拟模式（未连接真实 WireGuard 网关）',
      'kv.linuxOk': '接口 {iface} 运行正常', 'kv.linuxErr': '接口 {iface} 不可用',
      'ov.recent': '最近操作', 'ov.recentHint': '最新 8 条审计日志',
      'th.time': '时间', 'th.actor': '操作人', 'th.action': '动作', 'th.detail': '详情',
      'ov.noRecords': '暂无记录',
      'users.title': '全部用户（{n}）', 'users.search': '搜索邮箱 / 姓名', 'users.new': '新建用户',
      'th.email': '邮箱', 'th.name': '姓名', 'th.role': '角色', 'th.status': '状态', 'th.devices': '设备数',
      'th.lastLogin': '最近登录', 'th.actions': '操作',
      'users.self': '当前账号', 'role.admin': '管理员', 'role.user': '普通用户',
      'status.active': '正常', 'status.disabled': '已禁用',
      'btn.disable': '禁用', 'btn.enable': '启用', 'btn.resetPwd': '重置密码',
      'btn.makeAdmin': '设为管理员', 'btn.makeUser': '设为普通用户', 'btn.delete': '删除',
      'users.empty': '没有匹配的用户', 'users.enabled': '已启用', 'users.disabled': '已禁用', 'users.roleUpdated': '角色已更新',
      'users.created': '用户已创建', 'users.fillRequired': '请填写邮箱和密码', 'users.pwdTooShort': '密码至少 8 位',
      'users.pwdReset': '密码已重置', 'users.deleted': '用户已删除',
      'modal.newUser': '新建用户', 'modal.email': '邮箱', 'modal.name': '姓名', 'modal.nameOpt': '选填',
      'modal.password': '初始密码', 'modal.pwdPlaceholder': '至少 8 位', 'modal.role': '角色',
      'modal.resetPwd': '重置密码 · {email}', 'modal.newPwd': '新密码', 'btn.reset': '重置',
      'modal.delUser': '删除用户',
      'modal.delUserBody': '确定删除 <b>{email}</b> 吗？<br><span class="muted">该用户的所有设备会立即从网关移除，此操作不可恢复。</span>',
      'btn.confirmDelete': '确认删除',
      'devices.title': '已绑定设备（{n}）', 'devices.hint': '解绑后该设备立即失去内网访问权限',
      'th.online': '状态', 'th.handshake': '最近握手', 'devices.online': '在线', 'devices.offline': '离线',
      'btn.unbind': '解绑', 'devices.empty': '暂无已绑定的设备', 'devices.unbound': '设备已解绑',
      'modal.unbind': '解绑设备',
      'modal.unbindBody': '确定解绑 <b>{name}</b>（{email}）吗？<br><span class="muted">该设备的 WireGuard 密钥会从网关移除，需重新绑定才能再次连接。</span>',
      'btn.confirmUnbind': '确认解绑',
      'server.title': 'WireGuard 网关参数', 'server.hint': '保存后新绑定的设备将使用新参数',
      'f.name': '网关名称', 'f.port': '监听端口', 'f.endpoint': '对外地址（客户端连接用，域名:端口）',
      'f.endpointTip': '需保证外网可访问该 UDP 端口，云服务器安全组 / 防火墙要放行 {port}/udp。',
      'f.pubkey': '服务端公钥',
      'f.pubkeyTip': '在网关机上执行 <code>wg show {iface} public-key</code> 获取，客户端会用它与网关握手。',
      'f.dns': 'DNS', 'f.subnet': '内网网段（只读）', 'btn.saveServer': '保存网关配置',
      'server.driverInfo': '驱动：{driver} · 接口：{iface}', 'server.saved': '网关配置已保存',
      'policy.title': '注册策略', 'policy.reg': '开放自助注册', 'policy.regDesc': '关闭后只能由管理员在后台创建账号',
      'policy.invite': '注册需要邀请码', 'policy.inviteDesc': '开启后新用户注册必须填写有效邀请码',
      'policy.note': '修改后立即生效，客户端无需更新。', 'policy.saved': '注册策略已更新',
      'checklist.title': '部署检查清单',
      'checklist.1k': '1. 网关接口', 'checklist.1v': '在 Linux 网关机上启用 <span class="mono">{iface}</span>（<span class="mono">systemctl enable --now wg-quick@{iface}</span>），地址为网段首个可用 IP（如 <span class="mono">{gw}/24</span>）。',
      'checklist.2k': '2. 开启转发', 'checklist.2v': '网关机开启 <span class="mono">net.ipv4.ip_forward=1</span>，并配置 NAT 规则把客户端流量转发到内网 / 外网。',
      'checklist.3k': '3. 后端权限', 'checklist.3v': '后端服务需要对 <span class="mono">wg</span> 命令有执行权限（建议以 root 运行或配置 sudoers）。',
      'checklist.4k': '4. 放行端口', 'checklist.4v': '云安全组放行 <span class="mono">{port}/udp</span> 以及管理后台的 <span class="mono">8000/tcp</span>。',
      'invites.title': '生成邀请码', 'invites.hintOn': '当前已开启邀请制，注册必须填写邀请码', 'invites.hintOff': '当前未开启邀请制，邀请码暂不影响注册',
      'invites.uses': '可使用次数', 'invites.hours': '有效期（小时，0 为永不过期）', 'invites.generate': '生成邀请码',
      'invites.all': '全部邀请码（{n}）', 'th.code': '邀请码', 'th.used': '已用 / 上限', 'th.expires': '过期时间', 'th.created': '创建时间',
      'invites.never': '永不过期', 'invites.st.disabled': '已作废', 'invites.st.expired': '已过期', 'invites.st.exhausted': '已用完', 'invites.st.active': '可用',
      'btn.revoke': '作废', 'invites.empty': '还没有邀请码', 'invites.generated': '邀请码已生成：{code}', 'invites.revoked': '邀请码已作废',
      'audit.title': '审计日志（最近 {n} 条）', 'audit.hint': '记录登录、设备绑定/解绑、后台管理等关键操作',
      'th.target': '对象', 'th.sourceIp': '来源 IP', 'audit.empty': '暂无日志',
      'audit.auth.login': '登录', 'audit.auth.login_failed': '登录失败', 'audit.auth.register': '注册', 'audit.auth.change_password': '修改密码',
      'audit.device.register': '绑定设备', 'audit.device.revoke': '解绑设备',
      'audit.admin.user_create': '创建用户', 'audit.admin.user_update': '更新用户', 'audit.admin.user_delete': '删除用户',
      'audit.admin.device_revoke': '强制解绑', 'audit.admin.server_update': '更新网关', 'audit.admin.settings_update': '更新策略',
      'audit.admin.invite_create': '生成邀请码', 'audit.admin.invite_disable': '作废邀请码',
    },
    en: {
      'app.title': 'IntraVPN Admin',
      'app.subtitle': 'Remote Intranet Access · Admin Console',
      'nav.section': 'Workspace',
      'nav.overview': 'Overview', 'nav.users': 'Users', 'nav.devices': 'Devices', 'nav.server': 'Gateway',
      'nav.invites': 'Invites', 'nav.audit': 'Audit log', 'nav.logout': 'Sign out',
      'login.email': 'Admin email', 'login.password': 'Password', 'login.submit': 'Sign in', 'login.passwordPh': 'Enter your password',
      'login.tip': 'The default admin account comes from deployment environment variables. Please change the password after your first sign-in.',
      'login.notAdmin': 'This account is not an administrator.', 'login.success': 'Signed in',
      'common.loading': 'Loading…', 'common.loadFailed': 'Failed to load: {msg}', 'common.cancel': 'Cancel',
      'common.confirm': 'Confirm', 'common.copied': 'Copied: {code}', 'common.none': '—',
      'pill.mock': 'Mock gateway', 'pill.error': 'Gateway error', 'pill.ok': 'WireGuard · {driver}',
      'stat.users': 'Total users', 'stat.usersSub': '{n} active',
      'stat.online': 'Online devices', 'stat.onlineSub': 'Handshake within 3 minutes',
      'stat.rx': 'Total download', 'stat.rxSub': 'Gateway → clients',
      'stat.tx': 'Total upload', 'stat.txSub': 'Clients → gateway · {total} total',
      'stat.deviceUnit': '',
      'ov.top': 'Traffic by device', 'ov.topHint': 'Source: {src}', 'src.mock': 'mock driver', 'src.kernel': 'WireGuard kernel stats',
      'th.device': 'Device', 'th.user': 'User', 'th.platform': 'Platform', 'th.ip': 'VPN IP', 'th.down': 'Download', 'th.up': 'Upload',
      'ov.empty': 'No devices yet. Sign in from a client and bind your first device.',
      'ov.gateway': 'Gateway status', 'ov.ok': 'Healthy', 'ov.bad': 'Error',
      'kv.name': 'Gateway name', 'kv.endpoint': 'Public endpoint', 'kv.pubkey': 'Server public key', 'kv.subnet': 'VPN subnet',
      'kv.iface': 'Interface / driver', 'kv.status': 'Status',
      'kv.defaultName': 'Default gateway', 'kv.mockMsg': 'Mock mode (no real WireGuard gateway connected)',
      'kv.linuxOk': 'Interface {iface} is up', 'kv.linuxErr': 'Interface {iface} is unavailable',
      'ov.recent': 'Recent activity', 'ov.recentHint': 'Latest 8 audit entries',
      'th.time': 'Time', 'th.actor': 'Actor', 'th.action': 'Action', 'th.detail': 'Details',
      'ov.noRecords': 'No records yet',
      'users.title': 'All users ({n})', 'users.search': 'Search email or name', 'users.new': 'New user',
      'th.email': 'Email', 'th.name': 'Name', 'th.role': 'Role', 'th.status': 'Status', 'th.devices': 'Devices',
      'th.lastLogin': 'Last sign-in', 'th.actions': 'Actions',
      'users.self': 'You', 'role.admin': 'Admin', 'role.user': 'Member',
      'status.active': 'Active', 'status.disabled': 'Disabled',
      'btn.disable': 'Disable', 'btn.enable': 'Enable', 'btn.resetPwd': 'Reset password',
      'btn.makeAdmin': 'Make admin', 'btn.makeUser': 'Make member', 'btn.delete': 'Delete',
      'users.empty': 'No matching users', 'users.enabled': 'Enabled', 'users.disabled': 'Disabled', 'users.roleUpdated': 'Role updated',
      'users.created': 'User created', 'users.fillRequired': 'Email and password are required', 'users.pwdTooShort': 'Password must be at least 8 characters',
      'users.pwdReset': 'Password reset', 'users.deleted': 'User deleted',
      'modal.newUser': 'New user', 'modal.email': 'Email', 'modal.name': 'Name', 'modal.nameOpt': 'optional',
      'modal.password': 'Initial password', 'modal.pwdPlaceholder': 'At least 8 characters', 'modal.role': 'Role',
      'modal.resetPwd': 'Reset password · {email}', 'modal.newPwd': 'New password', 'btn.reset': 'Reset',
      'modal.delUser': 'Delete user',
      'modal.delUserBody': 'Delete <b>{email}</b>?<br><span class="muted">All devices of this user will be removed from the gateway immediately. This cannot be undone.</span>',
      'btn.confirmDelete': 'Delete user',
      'devices.title': 'Bound devices ({n})', 'devices.hint': 'Unbinding revokes intranet access immediately',
      'th.online': 'Status', 'th.handshake': 'Last handshake', 'devices.online': 'Online', 'devices.offline': 'Offline',
      'btn.unbind': 'Unbind', 'devices.empty': 'No bound devices', 'devices.unbound': 'Device unbound',
      'modal.unbind': 'Unbind device',
      'modal.unbindBody': 'Unbind <b>{name}</b> ({email})?<br><span class="muted">Its WireGuard key will be removed from the gateway and it must be bound again to reconnect.</span>',
      'btn.confirmUnbind': 'Unbind device',
      'server.title': 'WireGuard gateway', 'server.hint': 'Newly bound devices will use the updated settings',
      'f.name': 'Gateway name', 'f.port': 'Listen port', 'f.endpoint': 'Public endpoint (host:port used by clients)',
      'f.endpointTip': 'Make sure this UDP port is reachable from the internet — allow {port}/udp in your security group / firewall.',
      'f.pubkey': 'Server public key',
      'f.pubkeyTip': 'Run <code>wg show {iface} public-key</code> on the gateway. Clients use this key to handshake.',
      'f.dns': 'DNS', 'f.subnet': 'VPN subnet (read-only)', 'btn.saveServer': 'Save gateway',
      'server.driverInfo': 'Driver: {driver} · Interface: {iface}', 'server.saved': 'Gateway settings saved',
      'policy.title': 'Sign-up policy', 'policy.reg': 'Open self sign-up', 'policy.regDesc': 'When off, only admins can create accounts',
      'policy.invite': 'Require invite code', 'policy.inviteDesc': 'New users must provide a valid invite code',
      'policy.note': 'Changes take effect immediately. No client update needed.', 'policy.saved': 'Sign-up policy updated',
      'checklist.title': 'Deployment checklist',
      'checklist.1k': '1. Gateway interface', 'checklist.1v': 'Enable <span class="mono">{iface}</span> on the Linux gateway (<span class="mono">systemctl enable --now wg-quick@{iface}</span>) using the first usable IP of the subnet (e.g. <span class="mono">{gw}/24</span>).',
      'checklist.2k': '2. IP forwarding', 'checklist.2v': 'Enable <span class="mono">net.ipv4.ip_forward=1</span> and add NAT rules so client traffic reaches the intranet / internet.',
      'checklist.3k': '3. Backend privileges', 'checklist.3v': 'The backend needs permission to run <span class="mono">wg</span> (run as root or configure sudoers).',
      'checklist.4k': '4. Open ports', 'checklist.4v': 'Allow <span class="mono">{port}/udp</span> and <span class="mono">8000/tcp</span> for the admin console.',
      'invites.title': 'Generate invite code', 'invites.hintOn': 'Invite-only sign-up is enabled — new users must enter a code', 'invites.hintOff': 'Invite-only sign-up is off — codes have no effect right now',
      'invites.uses': 'Max uses', 'invites.hours': 'Valid for (hours, 0 = never expires)', 'invites.generate': 'Generate',
      'invites.all': 'All invite codes ({n})', 'th.code': 'Code', 'th.used': 'Used / limit', 'th.expires': 'Expires', 'th.created': 'Created',
      'invites.never': 'Never', 'invites.st.disabled': 'Revoked', 'invites.st.expired': 'Expired', 'invites.st.exhausted': 'Used up', 'invites.st.active': 'Active',
      'btn.revoke': 'Revoke', 'invites.empty': 'No invite codes yet', 'invites.generated': 'Invite code created: {code}', 'invites.revoked': 'Invite code revoked',
      'audit.title': 'Audit log (latest {n})', 'audit.hint': 'Sign-ins, device binding / unbinding and admin actions',
      'th.target': 'Target', 'th.sourceIp': 'Source IP', 'audit.empty': 'No entries yet',
      'audit.auth.login': 'Sign in', 'audit.auth.login_failed': 'Failed sign-in', 'audit.auth.register': 'Sign up', 'audit.auth.change_password': 'Password changed',
      'audit.device.register': 'Device bound', 'audit.device.revoke': 'Device unbound',
      'audit.admin.user_create': 'User created', 'audit.admin.user_update': 'User updated', 'audit.admin.user_delete': 'User deleted',
      'audit.admin.device_revoke': 'Device revoked', 'audit.admin.server_update': 'Gateway updated', 'audit.admin.settings_update': 'Policy updated',
      'audit.admin.invite_create': 'Invite created', 'audit.admin.invite_disable': 'Invite revoked',
    },
  };

  const LANG_KEY = 'ivpn_admin_lang';
  let lang = localStorage.getItem(LANG_KEY) || ((navigator.language || 'zh').toLowerCase().startsWith('zh') ? 'zh' : 'en');
  if (!I18N[lang]) lang = 'zh';

  function t(key, vars) {
    const dict = I18N[lang] || I18N.zh;
    let s = dict[key];
    if (s === undefined) s = I18N.zh[key] !== undefined ? I18N.zh[key] : key;
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined || vars[k] === null ? '' : String(vars[k])));
  }

  function applyStatic() {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = t('app.title');
    $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $$('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    $$('[data-lang-switch] button').forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
    if (state.user) renderMe();
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lang-switch] button');
    if (!btn) return;
    if (btn.dataset.lang === lang) return;
    lang = btn.dataset.lang;
    localStorage.setItem(LANG_KEY, lang);
    applyStatic();
    if (state.token) loadTab();
  });

  /* ================= 工具 ================= */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return `${n} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let v = n / 1024, i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return `${v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return esc(iso);
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function fmtAgo(ts) {
    if (!ts) return lang === 'zh' ? '从未' : 'Never';
    const diff = Math.floor(Date.now() / 1000) - ts;
    if (lang === 'zh') {
      if (diff < 0) return '刚刚';
      if (diff < 60) return `${diff} 秒前`;
      if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
      if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
      return `${Math.floor(diff / 86400)} 天前`;
    }
    if (diff < 0) return 'just now';
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  }

  const state = {
    token: localStorage.getItem('ivpn_admin_token') || '',
    user: JSON.parse(localStorage.getItem('ivpn_admin_user') || 'null'),
    tab: 'overview',
    usersQuery: '',
  };

  let toastTimer = null;
  function toast(msg, isErr = false) {
    const el = $('#toast');
    el.textContent = msg;
    el.className = `toast${isErr ? ' err' : ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  async function api(path, { method = 'GET', body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    let res;
    try {
      res = await fetch(`/api/v1${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      throw new Error(lang === 'zh' ? '无法连接服务器，请检查网络' : 'Cannot reach the server. Check your network.');
    }
    let data = null;
    try { data = await res.json(); } catch (_) { /* ignore */ }
    if (res.status === 401) {
      logout(true);
      throw new Error((data && data.detail) || (lang === 'zh' ? '登录已失效，请重新登录' : 'Session expired. Please sign in again.'));
    }
    if (!res.ok) {
      let msg = (data && data.detail) || `Request failed (${res.status})`;
      if (Array.isArray(msg)) msg = msg.map((m) => m.msg || JSON.stringify(m)).join('；');
      throw new Error(msg);
    }
    return data;
  }

  /* ================= 弹窗 ================= */
  let modalSubmit = null;
  function openModal({ title, bodyHtml, submitText = t('common.confirm'), danger = false, onSubmit }) {
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = bodyHtml;
    $('#modal-foot').innerHTML = `
      <button class="btn ghost" id="modal-cancel">${esc(t('common.cancel'))}</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" id="modal-ok">${esc(submitText)}</button>`;
    $('#modal-cancel').onclick = closeModal;
    modalSubmit = onSubmit;
    $('#modal-ok').onclick = async () => {
      const btn = $('#modal-ok');
      btn.disabled = true;
      try {
        const ok = await modalSubmit();
        if (ok !== false) closeModal();
      } catch (e) {
        toast(e.message, true);
      } finally {
        btn.disabled = false;
      }
    };
    $('#modal-mask').classList.remove('hidden');
    const first = $('#modal-body input, #modal-body select');
    if (first) setTimeout(() => first.focus(), 30);
  }
  function closeModal() {
    $('#modal-mask').classList.add('hidden');
    modalSubmit = null;
  }
  $('#modal-close').onclick = closeModal;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  /* ================= 登录 / 登出 ================= */
  function showLogin() {
    $('#app-view').classList.add('hidden');
    $('#login-view').classList.remove('hidden');
  }

  function logout(silent = false) {
    state.token = '';
    state.user = null;
    localStorage.removeItem('ivpn_admin_token');
    localStorage.removeItem('ivpn_admin_user');
    if (!silent) toast(lang === 'zh' ? '已退出登录' : 'Signed out');
    showLogin();
  }

  function renderMe() {
    const u = state.user;
    if (!u) return;
    const initial = (u.name || u.email || '?').slice(0, 1).toUpperCase();
    $('#side-me').innerHTML = `<div class="avatar">${esc(initial)}</div><div class="info"><b>${esc(u.name || u.email)}</b><span>${esc(u.email)}</span></div>`;
  }

  function enterApp(user) {
    state.user = user;
    localStorage.setItem('ivpn_admin_token', state.token);
    localStorage.setItem('ivpn_admin_user', JSON.stringify(user));
    $('#login-view').classList.add('hidden');
    $('#app-view').classList.remove('hidden');
    renderMe();
    switchTab(state.tab || 'overview');
  }

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('#login-error');
    errEl.textContent = '';
    const btn = $('#login-btn');
    btn.disabled = true;
    try {
      const data = await api('/auth/login', {
        method: 'POST',
        body: { email: $('#login-email').value.trim(), password: $('#login-password').value },
      });
      if (data.user.role !== 'admin') {
        errEl.textContent = t('login.notAdmin');
        return;
      }
      state.token = data.token;
      state.user = data.user;
      enterApp(data.user);
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });

  $('#logout-btn').addEventListener('click', () => logout());

  /* ================= 导航 ================= */
  $('#nav').addEventListener('click', (e) => {
    const a = e.target.closest('a[data-tab]');
    if (!a) return;
    e.preventDefault();
    switchTab(a.dataset.tab);
  });

  function switchTab(tab) {
    state.tab = tab;
    $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
    $('#page-title').textContent = t(`nav.${tab}`);
    loadTab();
  }

  async function loadTab() {
    const view = $('#view');
    view.innerHTML = `<div class="empty">${esc(t('common.loading'))}</div>`;
    try {
      const renderers = { overview: renderOverview, users: renderUsers, devices: renderDevices, server: renderServer, invites: renderInvites, audit: renderAudit };
      await renderers[state.tab]();
    } catch (err) {
      view.innerHTML = `<div class="empty">${esc(t('common.loadFailed', { msg: err.message }))}</div>`;
    }
  }

  $('#refresh-btn').addEventListener('click', () => { loadTab(); toast(lang === 'zh' ? '已刷新' : 'Refreshed'); });

  async function loadDriverPill() {
    try {
      const res = await fetch('/api/v1/health');
      const h = await res.json();
      const pill = $('#driver-pill');
      if (h.driver === 'mock') {
        pill.className = 'pill warn';
        pill.textContent = t('pill.mock');
      } else if (h.ok) {
        pill.className = 'pill';
        pill.textContent = t('pill.ok', { driver: h.driver });
      } else {
        pill.className = 'pill off';
        pill.textContent = t('pill.error');
      }
    } catch (_) { /* noop */ }
  }

  /* ================= 概览 ================= */
  async function renderOverview() {
    const [d] = await Promise.all([api('/admin/overview'), loadDriverPill()]);
    const s = d.server;
    const gwName = s.name === '默认网关' ? t('kv.defaultName') : s.name;
    const driverMsg = d.driver.mode === 'mock'
      ? t('kv.mockMsg')
      : (d.driver.ok ? t('kv.linuxOk', { iface: s.interface }) : t('kv.linuxErr', { iface: s.interface }));
    const trafficTotal = d.traffic.rx + d.traffic.tx;
    const topRows = d.top_devices.length
      ? d.top_devices.map((x) => `
          <tr>
            <td><span class="dot ${x.online ? 'on' : ''}"></span><b>${esc(x.name)}</b></td>
            <td class="muted">${esc(x.email)}</td>
            <td><span class="tag">${esc(x.platform)}</span></td>
            <td class="mono">${esc(x.ip)}</td>
            <td style="font-variant-numeric:tabular-nums">${fmtBytes(x.rx)}</td>
            <td style="font-variant-numeric:tabular-nums">${fmtBytes(x.tx)}</td>
          </tr>`).join('')
      : `<tr><td colspan="6"><div class="empty">${esc(t('ov.empty'))}</div></td></tr>`;

    const auditRows = d.recent_audit.length
      ? d.recent_audit.map((l) => `<tr>
            <td class="muted small-text" style="white-space:nowrap">${fmtTime(l.created_at)}</td>
            <td class="ellipsis" title="${esc(l.actor)}">${esc(l.actor || '—')}</td>
            <td><span class="tag blue">${esc(actionLabel(l.action))}</span></td>
            <td class="ellipsis muted" title="${esc(l.detail || '')}">${esc(l.detail || '—')}</td>
          </tr>`).join('')
      : `<tr><td colspan="4"><div class="empty">${esc(t('ov.noRecords'))}</div></td></tr>`;

    $('#view').innerHTML = `
      <div class="grid-stats">
        <div class="stat">
          <div class="label">${esc(t('stat.users'))}</div>
          <div class="value">${d.users_total}</div>
          <div class="sub">${esc(t('stat.usersSub', { n: d.users_active }))}</div>
        </div>
        <div class="stat">
          <div class="label">${esc(t('stat.online'))}</div>
          <div class="value">${d.devices_online}<small>/ ${d.devices_active} ${esc(t('stat.deviceUnit'))}</small></div>
          <div class="sub">${esc(t('stat.onlineSub'))}</div>
        </div>
        <div class="stat">
          <div class="label">${esc(t('stat.rx'))}</div>
          <div class="value">${fmtBytes(d.traffic.rx)}</div>
          <div class="sub">${esc(t('stat.rxSub'))}</div>
        </div>
        <div class="stat">
          <div class="label">${esc(t('stat.tx'))}</div>
          <div class="value">${fmtBytes(d.traffic.tx)}</div>
          <div class="sub">${esc(t('stat.txSub', { total: fmtBytes(trafficTotal) }))}</div>
        </div>
      </div>

      <div class="row-2">
        <div class="card">
          <div class="card-head"><h3>${esc(t('ov.top'))}</h3><span class="hint">${esc(t('ov.topHint', { src: d.driver.mode === 'mock' ? t('src.mock') : t('src.kernel') }))}</span></div>
          <div class="tbl-wrap">
            <table>
              <thead><tr><th>${esc(t('th.device'))}</th><th>${esc(t('th.user'))}</th><th>${esc(t('th.platform'))}</th><th>${esc(t('th.ip'))}</th><th>${esc(t('th.down'))}</th><th>${esc(t('th.up'))}</th></tr></thead>
              <tbody>${topRows}</tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>${esc(t('ov.gateway'))}</h3><span class="tag ${d.driver.ok ? 'green' : 'red'}">${esc(d.driver.ok ? t('ov.ok') : t('ov.bad'))}</span></div>
          <div class="card-body">
            <div class="kv">
              <div class="k">${esc(t('kv.name'))}</div><div class="v">${esc(gwName)}</div>
              <div class="k">${esc(t('kv.endpoint'))}</div><div class="v mono">${esc(s.endpoint)}</div>
              <div class="k">${esc(t('kv.pubkey'))}</div><div class="v mono ellipsis" title="${esc(s.public_key)}">${esc(s.public_key)}</div>
              <div class="k">${esc(t('kv.subnet'))}</div><div class="v mono">${esc(s.subnet)}</div>
              <div class="k">${esc(t('kv.iface'))}</div><div class="v mono">${esc(s.interface)} · ${esc(s.driver)}</div>
              <div class="k">${esc(t('kv.status'))}</div><div class="v muted">${esc(driverMsg)}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>${esc(t('ov.recent'))}</h3><span class="hint">${esc(t('ov.recentHint'))}</span></div>
        <div class="tbl-wrap">
          <table>
            <thead><tr><th style="width:150px">${esc(t('th.time'))}</th><th>${esc(t('th.actor'))}</th><th>${esc(t('th.action'))}</th><th>${esc(t('th.detail'))}</th></tr></thead>
            <tbody>${auditRows}</tbody>
          </table>
        </div>
      </div>`;
  }

  function actionLabel(code) {
    const key = `audit.${code}`;
    return (I18N[lang] && I18N[lang][key]) || code;
  }

  /* ================= 用户管理 ================= */
  async function renderUsers() {
    const q = state.usersQuery ? `?q=${encodeURIComponent(state.usersQuery)}` : '';
    const { items } = await api(`/admin/users${q}`);
    const rows = items.length ? items.map((u) => {
      const isSelf = state.user && u.id === state.user.id;
      return `
      <tr>
        <td><b>${esc(u.email)}</b>${isSelf ? ` <span class="tag blue">${esc(t('users.self'))}</span>` : ''}</td>
        <td>${esc(u.name || '—')}</td>
        <td>${u.role === 'admin' ? `<span class="tag blue">${esc(t('role.admin'))}</span>` : `<span class="tag">${esc(t('role.user'))}</span>`}</td>
        <td>${u.status === 'active' ? `<span class="tag green">${esc(t('status.active'))}</span>` : `<span class="tag red">${esc(t('status.disabled'))}</span>`}</td>
        <td style="font-variant-numeric:tabular-nums">${u.device_count}</td>
        <td class="muted small-text" style="white-space:nowrap">${fmtTime(u.last_login_at)}</td>
        <td>
          <div class="actions">
            <button class="btn ghost small" data-act="toggle" data-id="${u.id}" data-status="${u.status}">${esc(u.status === 'active' ? t('btn.disable') : t('btn.enable'))}</button>
            <button class="btn ghost small" data-act="pwd" data-id="${u.id}" data-email="${esc(u.email)}">${esc(t('btn.resetPwd'))}</button>
            ${u.role === 'admin'
              ? `<button class="btn ghost small" data-act="role" data-id="${u.id}" data-role="user">${esc(t('btn.makeUser'))}</button>`
              : `<button class="btn ghost small" data-act="role" data-id="${u.id}" data-role="admin">${esc(t('btn.makeAdmin'))}</button>`}
            <button class="btn danger small" data-act="del" data-id="${u.id}" data-email="${esc(u.email)}">${esc(t('btn.delete'))}</button>
          </div>
        </td>
      </tr>`;
    }).join('') : `<tr><td colspan="7"><div class="empty">${esc(t('users.empty'))}</div></td></tr>`;

    $('#view').innerHTML = `
      <div class="card">
        <div class="card-head">
          <h3>${esc(t('users.title', { n: items.length }))}</h3>
          <div class="actions">
            <input id="user-search" placeholder="${esc(t('users.search'))}" value="${esc(state.usersQuery)}" style="width:220px;margin:0;height:32px;font-size:13px">
            <button class="btn primary small" id="add-user-btn">＋ ${esc(t('users.new'))}</button>
          </div>
        </div>
        <div class="tbl-wrap">
          <table>
            <thead><tr><th>${esc(t('th.email'))}</th><th>${esc(t('th.name'))}</th><th>${esc(t('th.role'))}</th><th>${esc(t('th.status'))}</th><th>${esc(t('th.devices'))}</th><th>${esc(t('th.lastLogin'))}</th><th style="width:360px">${esc(t('th.actions'))}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;

    $('#user-search').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { state.usersQuery = e.target.value.trim(); loadTab(); }
    });

    $('#add-user-btn').onclick = () => openModal({
      title: t('modal.newUser'),
      submitText: lang === 'zh' ? '创建' : 'Create',
      bodyHtml: `
        <label>${esc(t('modal.email'))}<input id="m-email" type="email" placeholder="user@example.com"></label>
        <label>${esc(t('modal.name'))} <span class="muted" style="font-weight:400">(${esc(t('modal.nameOpt'))})</span><input id="m-name"></label>
        <label>${esc(t('modal.password'))}<input id="m-pwd" type="password" placeholder="${esc(t('modal.pwdPlaceholder'))}"></label>
        <label>${esc(t('modal.role'))}
          <select id="m-role"><option value="user">${esc(t('role.user'))}</option><option value="admin">${esc(t('role.admin'))}</option></select>
        </label>`,
      onSubmit: async () => {
        const email = $('#m-email').value.trim();
        const password = $('#m-pwd').value;
        if (!email || !password) { toast(t('users.fillRequired'), true); return false; }
        await api('/admin/users', { method: 'POST', body: { email, name: $('#m-name').value.trim(), password, role: $('#m-role').value } });
        toast(t('users.created'));
        loadTab();
      },
    });

    $('#view').onclick = async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const { act, id, email } = btn.dataset;
      try {
        if (act === 'toggle') {
          const next = btn.dataset.status === 'active' ? 'disabled' : 'active';
          await api(`/admin/users/${id}`, { method: 'PATCH', body: { status: next } });
          toast(next === 'active' ? t('users.enabled') : t('users.disabled'));
          loadTab();
        } else if (act === 'role') {
          await api(`/admin/users/${id}`, { method: 'PATCH', body: { role: btn.dataset.role } });
          toast(t('users.roleUpdated'));
          loadTab();
        } else if (act === 'pwd') {
          openModal({
            title: t('modal.resetPwd', { email }),
            submitText: t('btn.reset'),
            bodyHtml: `<label>${esc(t('modal.newPwd'))}<input id="m-newpwd" type="password" placeholder="${esc(t('modal.pwdPlaceholder'))}"></label>`,
            onSubmit: async () => {
              const pwd = $('#m-newpwd').value;
              if (pwd.length < 8) { toast(t('users.pwdTooShort'), true); return false; }
              await api(`/admin/users/${id}`, { method: 'PATCH', body: { password: pwd } });
              toast(t('users.pwdReset'));
            },
          });
        } else if (act === 'del') {
          openModal({
            title: t('modal.delUser'),
            submitText: t('btn.confirmDelete'),
            danger: true,
            bodyHtml: `<p>${t('modal.delUserBody', { email: esc(email) })}</p>`,
            onSubmit: async () => {
              await api(`/admin/users/${id}`, { method: 'DELETE' });
              toast(t('users.deleted'));
              loadTab();
            },
          });
        }
      } catch (err) { toast(err.message, true); }
    };
  }

  /* ================= 设备与节点 ================= */
  async function renderDevices() {
    const { items } = await api('/admin/devices');
    const rows = items.length ? items.map((d) => `
      <tr>
        <td><span class="dot ${d.online ? 'on' : ''}"></span><b>${esc(d.name)}</b></td>
        <td class="muted">${esc(d.email)}</td>
        <td><span class="tag">${esc(d.platform)}</span></td>
        <td class="mono">${esc(d.ip)}</td>
        <td>${d.online ? `<span class="tag green">${esc(t('devices.online'))}</span>` : `<span class="tag">${esc(t('devices.offline'))}</span>`}</td>
        <td style="font-variant-numeric:tabular-nums">${fmtBytes(d.rx)}</td>
        <td style="font-variant-numeric:tabular-nums">${fmtBytes(d.tx)}</td>
        <td class="muted small-text" style="white-space:nowrap" title="${fmtTime(d.last_seen_at)}">${esc(fmtAgo(d.latest_handshake))}</td>
        <td><button class="btn danger small" data-id="${d.id}" data-name="${esc(d.name)}" data-email="${esc(d.email)}">${esc(t('btn.unbind'))}</button></td>
      </tr>`).join('') : `<tr><td colspan="9"><div class="empty">${esc(t('devices.empty'))}</div></td></tr>`;

    $('#view').innerHTML = `
      <div class="card">
        <div class="card-head"><h3>${esc(t('devices.title', { n: items.length }))}</h3><span class="hint">${esc(t('devices.hint'))}</span></div>
        <div class="tbl-wrap">
          <table>
            <thead><tr><th>${esc(t('th.device'))}</th><th>${esc(t('th.user'))}</th><th>${esc(t('th.platform'))}</th><th>${esc(t('th.ip'))}</th><th>${esc(t('th.online'))}</th><th>${esc(t('th.down'))}</th><th>${esc(t('th.up'))}</th><th>${esc(t('th.handshake'))}</th><th>${esc(t('th.actions'))}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;

    $('#view').onclick = (e) => {
      const btn = e.target.closest('button[data-id]');
      if (!btn) return;
      openModal({
        title: t('modal.unbind'),
        submitText: t('btn.confirmUnbind'),
        danger: true,
        bodyHtml: `<p>${t('modal.unbindBody', { name: esc(btn.dataset.name), email: esc(btn.dataset.email) })}</p>`,
        onSubmit: async () => {
          await api(`/admin/devices/${btn.dataset.id}`, { method: 'DELETE' });
          toast(t('devices.unbound'));
          loadTab();
        },
      });
    };
  }

  /* ================= 网关配置 ================= */
  async function renderServer() {
    const [s, settings] = await Promise.all([api('/admin/server'), api('/admin/settings')]);
    const gw = s.subnet.replace(/\.0\/24$/, '.1');
    const gwName = s.name === '默认网关' ? t('kv.defaultName') : s.name;
    $('#view').innerHTML = `
      <div class="row-2">
        <div class="card">
          <div class="card-head"><h3>${esc(t('server.title'))}</h3><span class="hint">${esc(t('server.hint'))}</span></div>
          <div class="card-body">
            <form id="server-form">
              <div class="form-grid">
                <label>${esc(t('f.name'))}<input id="s-name" value="${esc(gwName)}" required></label>
                <label>${esc(t('f.port'))}<input id="s-port" type="number" min="1" max="65535" value="${s.listen_port}" required></label>
                <label class="full">${esc(t('f.endpoint'))}
                  <input id="s-endpoint" value="${esc(s.endpoint)}" placeholder="vpn.example.com:51820" required>
                  <div class="field-tip">${esc(t('f.endpointTip', { port: s.listen_port }))}</div>
                </label>
                <label class="full">${esc(t('f.pubkey'))}
                  <input id="s-pubkey" class="mono" value="${esc(s.public_key)}" required>
                  <div class="field-tip">${t('f.pubkeyTip', { iface: esc(s.interface) })}</div>
                </label>
                <label>${esc(t('f.dns'))}<input id="s-dns" value="${esc(s.dns)}" required></label>
                <label>${esc(t('f.subnet'))}<input value="${esc(s.subnet)}" disabled></label>
              </div>
              <div class="form-actions">
                <button type="submit" class="btn primary">${esc(t('btn.saveServer'))}</button>
                <span class="muted small-text">${esc(t('server.driverInfo', { driver: s.driver, iface: s.interface }))}</span>
              </div>
            </form>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>${esc(t('policy.title'))}</h3></div>
          <div class="card-body">
            <div class="switch-row">
              <div><div class="t">${esc(t('policy.reg'))}</div><div class="d">${esc(t('policy.regDesc'))}</div></div>
              <label class="switch"><input type="checkbox" id="set-reg" ${settings.allow_registration ? 'checked' : ''}><span></span></label>
            </div>
            <div class="switch-row">
              <div><div class="t">${esc(t('policy.invite'))}</div><div class="d">${esc(t('policy.inviteDesc'))}</div></div>
              <label class="switch"><input type="checkbox" id="set-invite" ${settings.require_invite ? 'checked' : ''}><span></span></label>
            </div>
            <div class="field-tip" style="margin-top:14px">${esc(t('policy.note'))}</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>${esc(t('checklist.title'))}</h3></div>
        <div class="card-body">
          <div class="kv">
            <div class="k">${esc(t('checklist.1k'))}</div><div class="v">${t('checklist.1v', { iface: esc(s.interface), gw: esc(gw) })}</div>
            <div class="k">${esc(t('checklist.2k'))}</div><div class="v">${t('checklist.2v')}</div>
            <div class="k">${esc(t('checklist.3k'))}</div><div class="v">${t('checklist.3v')}</div>
            <div class="k">${esc(t('checklist.4k'))}</div><div class="v">${t('checklist.4v', { port: s.listen_port })}</div>
          </div>
        </div>
      </div>`;

    $('#server-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        await api('/admin/server', {
          method: 'PUT',
          body: {
            name: $('#s-name').value.trim(),
            endpoint: $('#s-endpoint').value.trim(),
            public_key: $('#s-pubkey').value.trim(),
            listen_port: Number($('#s-port').value),
            dns: $('#s-dns').value.trim(),
          },
        });
        toast(t('server.saved'));
        loadTab();
      } catch (err) { toast(err.message, true); } finally { btn.disabled = false; }
    });

    async function saveSettings(patch) {
      try {
        await api('/admin/settings', { method: 'PUT', body: patch });
        toast(t('policy.saved'));
      } catch (err) { toast(err.message, true); loadTab(); }
    }
    $('#set-reg').addEventListener('change', (e) => saveSettings({ allow_registration: e.target.checked }));
    $('#set-invite').addEventListener('change', (e) => saveSettings({ require_invite: e.target.checked }));
  }

  /* ================= 邀请码 ================= */
  async function renderInvites() {
    const [{ items }, settings] = await Promise.all([api('/admin/invites'), api('/admin/settings')]);
    const rows = items.length ? items.map((i) => {
      const dead = i.disabled || i.exhausted || i.expired;
      const status = i.disabled ? `<span class="tag red">${esc(t('invites.st.disabled'))}</span>`
        : i.expired ? `<span class="tag amber">${esc(t('invites.st.expired'))}</span>`
        : i.exhausted ? `<span class="tag">${esc(t('invites.st.exhausted'))}</span>` : `<span class="tag green">${esc(t('invites.st.active'))}</span>`;
      return `
        <tr>
          <td class="mono"><b>${esc(i.code)}</b></td>
          <td style="font-variant-numeric:tabular-nums">${i.used_count} / ${i.max_uses}</td>
          <td class="muted small-text">${i.expires_at ? fmtTime(i.expires_at) : esc(t('invites.never'))}</td>
          <td>${status}</td>
          <td class="muted small-text">${fmtTime(i.created_at)}</td>
          <td>
            <div class="actions">
              <button class="btn ghost small" data-copy="${esc(i.code)}" ${dead ? 'disabled' : ''}>${esc(lang === 'zh' ? '复制' : 'Copy')}</button>
              <button class="btn danger small" data-disable="${esc(i.code)}" ${i.disabled ? 'disabled' : ''}>${esc(t('btn.revoke'))}</button>
            </div>
          </td>
        </tr>`;
    }).join('') : `<tr><td colspan="6"><div class="empty">${esc(t('invites.empty'))}</div></td></tr>`;

    $('#view').innerHTML = `
      <div class="card">
        <div class="card-head">
          <h3>${esc(t('invites.title'))}</h3>
          <span class="hint">${esc(settings.require_invite ? t('invites.hintOn') : t('invites.hintOff'))}</span>
        </div>
        <div class="card-body">
          <form id="invite-form" class="form-grid" style="grid-template-columns: 170px 230px auto; align-items:end; justify-content:start">
            <label>${esc(t('invites.uses'))}<input id="i-uses" type="number" min="1" max="1000" value="1"></label>
            <label>${esc(t('invites.hours'))}<input id="i-hours" type="number" min="0" max="8760" value="24"></label>
            <div><button class="btn primary" type="submit">${esc(t('invites.generate'))}</button></div>
          </form>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>${esc(t('invites.all', { n: items.length }))}</h3></div>
        <div class="tbl-wrap">
          <table>
            <thead><tr><th>${esc(t('th.code'))}</th><th>${esc(t('th.used'))}</th><th>${esc(t('th.expires'))}</th><th>${esc(t('th.status'))}</th><th>${esc(t('th.created'))}</th><th>${esc(t('th.actions'))}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;

    $('#invite-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await api('/admin/invites', { method: 'POST', body: { max_uses: Number($('#i-uses').value), expires_hours: Number($('#i-hours').value) } });
        toast(t('invites.generated', { code: r.code }));
        loadTab();
      } catch (err) { toast(err.message, true); }
    });

    $('#view').onclick = async (e) => {
      const copyBtn = e.target.closest('button[data-copy]');
      if (copyBtn) {
        const code = copyBtn.dataset.copy;
        try { await navigator.clipboard.writeText(code); toast(t('common.copied', { code })); }
        catch (_) { toast(code); }
        return;
      }
      const disBtn = e.target.closest('button[data-disable]');
      if (disBtn) {
        try {
          await api(`/admin/invites/${disBtn.dataset.disable}`, { method: 'DELETE' });
          toast(t('invites.revoked'));
          loadTab();
        } catch (err) { toast(err.message, true); }
      }
    };
  }

  /* ================= 审计日志 ================= */
  async function renderAudit() {
    const { items } = await api('/admin/audit?limit=200');
    const rows = items.length ? items.map((l) => `
      <tr>
        <td class="muted small-text" style="white-space:nowrap">${fmtTime(l.created_at)}</td>
        <td>${esc(l.actor || '—')}</td>
        <td><span class="tag blue">${esc(actionLabel(l.action))}</span></td>
        <td class="muted">${esc(l.target || '—')}</td>
        <td class="muted ellipsis" title="${esc(l.detail || '')}">${esc(l.detail || '—')}</td>
        <td class="mono muted small-text">${esc(l.ip || '—')}</td>
      </tr>`).join('') : `<tr><td colspan="6"><div class="empty">${esc(t('audit.empty'))}</div></td></tr>`;

    $('#view').innerHTML = `
      <div class="card">
        <div class="card-head"><h3>${esc(t('audit.title', { n: items.length }))}</h3><span class="hint">${esc(t('audit.hint'))}</span></div>
        <div class="tbl-wrap">
          <table>
            <thead><tr><th>${esc(t('th.time'))}</th><th>${esc(t('th.actor'))}</th><th>${esc(t('th.action'))}</th><th>${esc(t('th.target'))}</th><th>${esc(t('th.detail'))}</th><th>${esc(t('th.sourceIp'))}</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }

  /* ================= 启动 ================= */
  applyStatic();
  (async function init() {
    if (!state.token) { showLogin(); return; }
    try {
      const me = await api('/auth/me');
      if (me.user.role !== 'admin') { logout(true); return; }
      enterApp(me.user);
    } catch (_) {
      showLogin();
    }
  })();
})();
