'use strict';
/**
 * WireGuard 本地能力：
 *  - generateKeyPair(): 用 X25519 在本地生成密钥对（私钥永远不离开本机）
 *  - buildConfig():     生成 wg-quick 格式配置
 *  - detectBackend():   探测本机可用的隧道后端（Windows: wireguard.exe / Linux: wg-quick）
 *  - TunnelManager:     启动 / 停止隧道（真实后端或模拟后端）
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const IFACE = 'IntraVPN'; // Windows 隧道服务名 / Linux 接口名
const WIN_SERVICE = `WireGuardTunnel$${IFACE}`; // WireGuard for Windows 安装的服务名格式

function generateKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const priv = privateKey.export({ type: 'pkcs8', format: 'der' }).subarray(-32).toString('base64');
  const pub = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');
  return { privateKey: priv, publicKey: pub };
}

function buildConfig({ privateKey, address, dns, peerPublicKey, endpoint, allowedIps, mtu }) {
  const lines = [
    '[Interface]',
    `PrivateKey = ${privateKey}`,
    `Address = ${address}`,
  ];
  if (dns) lines.push(`DNS = ${dns}`);
  if (mtu) lines.push(`MTU = ${mtu}`);
  lines.push('', '[Peer]', `PublicKey = ${peerPublicKey}`, `Endpoint = ${endpoint}`, `AllowedIPs = ${allowedIps}`, 'PersistentKeepalive = 25', '');
  return lines.join('\n');
}

function which(cmd) {
  try {
    const res = spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8', timeout: 4000 });
    if (res.status === 0 && res.stdout.trim()) return res.stdout.trim().split(/\r?\n/)[0].trim();
  } catch (_) { /* ignore */ }
  return '';
}

function findWireGuardExe() {
  if (process.env.INTRANET_VPN_WG_EXE && fs.existsSync(process.env.INTRANET_VPN_WG_EXE)) return process.env.INTRANET_VPN_WG_EXE;
  const candidates = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'WireGuard', 'wireguard.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'WireGuard', 'wireguard.exe'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  const found = which('wireguard.exe');
  return found || '';
}

function detectBackend(forceMock) {
  // label 为英文兜底文案，界面按 labelCode 做本地化
  if (forceMock) return { mode: 'mock', available: false, labelCode: 'backend.mockForced', label: 'Mock tunnel (forced)' };
  if (process.platform === 'win32') {
    const exe = findWireGuardExe();
    if (exe) return { mode: 'windows', available: true, exe, labelCode: 'backend.windows', label: 'WireGuard for Windows' };
    return { mode: 'mock', available: false, labelCode: 'backend.mockNoWin', label: 'Mock tunnel (WireGuard for Windows not found)' };
  }
  if (process.platform === 'linux') {
    const wgQuick = which('wg-quick');
    const wg = which('wg');
    if (wgQuick && wg) return { mode: 'linux', available: true, wgQuick, wg, labelCode: 'backend.linux', label: 'WireGuard (wg-quick)' };
    return { mode: 'mock', available: false, labelCode: 'backend.mockNoLinux', label: 'Mock tunnel (wireguard-tools not found)' };
  }
  return { mode: 'mock', available: false, labelCode: 'backend.mockUnsupported', label: 'Mock tunnel (platform not supported)' };
}

/** 以管理员身份运行（Windows: PowerShell Start-Process -Verb RunAs；Linux: pkexec / sudo -n） */
function runElevated(cmd, args, opts = {}) {
  const timeout = opts.timeout || 25000;
  const input = opts.input;
  if (process.platform === 'win32') {
    const quote = (s) => `'${String(s).replace(/'/g, "''")}'`;
    // 含空格的参数（如用户名带空格的配置路径）需要带双引号，Start-Process 才会把它当作单个参数传递
    const argLine = args.map((a) => {
      const s = String(a);
      return /[\s"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s;
    }).join(' ');
    const script = `$p = Start-Process -FilePath ${quote(cmd)} -ArgumentList ${quote(argLine)} -Verb RunAs -Wait -PassThru; exit $p.ExitCode`;
    const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      encoding: 'utf8', timeout,
    });
    if (res.error) return { ok: false, error: res.error.message };
    return { ok: res.status === 0, code: res.status, error: (res.stderr || res.stdout || '').trim() };
  }
  // Linux
  let bin = '';
  let argv = [];
  if (which('pkexec')) {
    bin = 'pkexec';
    argv = ['sh', '-c', [cmd, ...args].map((a) => `'${String(a).replace(/'/g, "'\\''")}'`).join(' ')];
  } else if (which('sudo')) {
    bin = 'sudo';
    argv = ['-n', 'sh', '-c', [cmd, ...args].map((a) => `'${String(a).replace(/'/g, "'\\''")}'`).join(' ')];
  } else {
    return { ok: false, error: 'Neither pkexec nor sudo is available to create the tunnel' };
  }
  const res = spawnSync(bin, argv, { encoding: 'utf8', timeout, input });
  if (res.error) return { ok: false, error: res.error.message };
  return { ok: res.status === 0, code: res.status, error: (res.stderr || res.stdout || '').trim() };
}

class TunnelManager {
  constructor({ confDir, backend, onLog }) {
    this.confDir = confDir;
    this.backend = backend;
    this.onLog = onLog || (() => {});
    this.mockRunning = false;
  }

  get mode() {
    return this.backend.mode;
  }

  get isMock() {
    return this.backend.mode === 'mock';
  }

  confPath() {
    return path.join(this.confDir, `${IFACE}.conf`);
  }

  async isRunning() {
    if (this.isMock) return this.mockRunning;
    if (this.backend.mode === 'windows') {
      const res = spawnSync('sc.exe', ['query', WIN_SERVICE], { encoding: 'utf8', timeout: 5000 });
      return /STATE\s*:\s*\d+\s+RUNNING/i.test(res.stdout || '');
    }
    if (this.backend.mode === 'linux') {
      const res = spawnSync('ip', ['link', 'show', 'dev', IFACE], { encoding: 'utf8', timeout: 5000 });
      return res.status === 0;
    }
    return false;
  }

  async connect(confText) {
    if (this.isMock) {
      this.mockRunning = true;
      this.onLog('info', 'tunnel.mockUp', {}, 'Mock tunnel established (WireGuard was not invoked)');
      return { ok: true };
    }
    if (this.backend.mode === 'windows') {
      fs.mkdirSync(this.confDir, { recursive: true });
      const file = this.confPath();
      fs.writeFileSync(file, confText, { mode: 0o600 });
      // 先清理可能残留的同名隧道服务
      if (await this.isRunning()) {
        runElevated(this.backend.exe, ['/uninstalltunnelservice', IFACE]);
      }
      const res = runElevated(this.backend.exe, ['/installtunnelservice', file]);
      if (!res.ok) {
        return { ok: false, code: 'tunnel.installFailed', error: res.error || 'Installing the tunnel service failed (administrator authorization may have been cancelled)' };
      }
      // 等待服务进入 RUNNING
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 500));
        if (await this.isRunning()) return { ok: true };
      }
      return { ok: false, code: 'tunnel.notRunning', error: 'The tunnel service did not start. Check the WireGuard log.' };
    }
    if (this.backend.mode === 'linux') {
      // 通过提权把配置写入 /etc/wireguard/IntraVPN.conf 并启动 wg-quick
      const script = `set -e; mkdir -p /etc/wireguard; cat > /etc/wireguard/${IFACE}.conf; chmod 600 /etc/wireguard/${IFACE}.conf; wg-quick down ${IFACE} >/dev/null 2>&1 || true; wg-quick up ${IFACE}`;
      const res = runElevated('/bin/sh', ['-c', script], { input: confText, timeout: 30000 });
      if (!res.ok) return { ok: false, code: 'tunnel.linuxFailed', error: res.error || 'wg-quick up failed' };
      return { ok: true };
    }
    return { ok: false, code: 'tunnel.unsupported', error: 'Unsupported tunnel backend' };
  }

  async disconnect() {
    if (this.isMock) {
      this.mockRunning = false;
      return { ok: true };
    }
    if (this.backend.mode === 'windows') {
      const res = runElevated(this.backend.exe, ['/uninstalltunnelservice', IFACE]);
      if (!res.ok && (await this.isRunning())) return { ok: false, code: 'tunnel.removeFailed', error: res.error || 'Removing the tunnel service failed' };
      return { ok: true };
    }
    if (this.backend.mode === 'linux') {
      const res = runElevated('/bin/sh', ['-c', `wg-quick down ${IFACE} >/dev/null 2>&1 || true`]);
      return { ok: true, error: res.ok ? '' : res.error };
    }
    return { ok: true };
  }
}

module.exports = { IFACE, generateKeyPair, buildConfig, detectBackend, TunnelManager };
