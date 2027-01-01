'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const wg = require('../lib/wireguard');

test('generateKeyPair 生成合法的 WireGuard 密钥对（X25519）', () => {
  const { privateKey, publicKey } = wg.generateKeyPair();
  const priv = Buffer.from(privateKey, 'base64');
  const pub = Buffer.from(publicKey, 'base64');
  assert.strictEqual(priv.length, 32);
  assert.strictEqual(pub.length, 32);

  // 用 Node 原生 X25519 从私钥推导公钥，验证两者匹配
  const der = Buffer.concat([Buffer.from('302e020100300506032b656e04220420', 'hex'), priv]);
  const keyObj = crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  const derived = crypto.createPublicKey(keyObj).export({ format: 'der', type: 'spki' }).subarray(-32);
  assert.strictEqual(derived.toString('base64'), publicKey);
});

test('buildConfig 输出标准 wg-quick 配置', () => {
  const conf = wg.buildConfig({
    privateKey: 'PRIV',
    address: '10.66.0.2/32',
    dns: '10.66.0.1',
    peerPublicKey: 'PUB',
    endpoint: 'vpn.example.com:51820',
    allowedIps: '10.66.0.0/24',
  });
  const lines = conf.split('\n');
  assert.ok(lines.includes('[Interface]'));
  assert.ok(lines.includes('PrivateKey = PRIV'));
  assert.ok(lines.includes('Address = 10.66.0.2/32'));
  assert.ok(lines.includes('DNS = 10.66.0.1'));
  assert.ok(lines.includes('[Peer]'));
  assert.ok(lines.includes('PublicKey = PUB'));
  assert.ok(lines.includes('Endpoint = vpn.example.com:51820'));
  assert.ok(lines.includes('AllowedIPs = 10.66.0.0/24'));
  assert.ok(lines.includes('PersistentKeepalive = 25'));
});

test('detectBackend 在强制 mock 时返回 mock 后端', () => {
  const backend = wg.detectBackend(true);
  assert.strictEqual(backend.mode, 'mock');
  assert.strictEqual(backend.available, false);
});

test('TunnelManager(mock) 可连接与断开', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'intravpn-'));
  const mgr = new wg.TunnelManager({ confDir: dir, backend: wg.detectBackend(true) });
  assert.strictEqual(mgr.isMock, true);
  assert.strictEqual(await mgr.isRunning(), false);
  const res = await mgr.connect('[Interface]\n');
  assert.strictEqual(res.ok, true);
  assert.strictEqual(await mgr.isRunning(), true);
  await mgr.disconnect();
  assert.strictEqual(await mgr.isRunning(), false);
});
