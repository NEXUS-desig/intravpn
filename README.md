# IntraVPN · 异地内网访问（WireGuard）全栈方案

一套自建的「异地安全访问内网」软件：**账号体系 + 管理后台 + Windows / Linux / Android 客户端 + WireGuard 网关下发**。
客户端在本机生成密钥、一键连接；管理员在后台管理用户、设备、网关参数、邀请码与审计日志。

![概览](docs/screenshots/admin-overview.png)

## 1. 组成

| 模块 | 目录 | 技术栈 | 状态 |
| --- | --- | --- | --- |
| 后端服务 + 管理后台 | `server/` | Python 3.10+ / FastAPI / SQLite / 原生 JS 单页后台 | ✅ 已在本机运行并通过 7 项接口测试 |
| 桌面客户端（Windows / Linux） | `desktop/` | Electron + Node `crypto`(X25519) + `wireguard.exe` / `wg-quick` | ✅ 已在本机实测：登录 → 绑定 → 连接 → 断开 |
| Android 客户端 | `android/` | Kotlin + Material3 + `com.wireguard.android:tunnel`(GoBackend) | ⚠️ 源码完整，本机无 Android SDK，未编译，需用 Android Studio 构建 |

```
┌────────────────────────────── Linux 网关机 ──────────────────────────────┐
│                                                                          │
│   IntraVPN 后端 (FastAPI :8000)          WireGuard 内核接口 wg0           │
│   ├─ /api/v1/auth/*     注册/登录/JWT     ├─ 地址 10.66.0.1/24            │
│   ├─ /api/v1/devices/*  绑定/心跳/下发    ├─ 监听 51820/udp               │
│   ├─ /api/v1/admin/*    管理接口          └─ 对等端由后端通过 `wg set` 实时增删 │
│   └─ /admin/            管理后台页面           │                          │
│                                              ▼ NAT / 转发                 │
│                                        公司内网 192.168.x.x / 10.x.x.x    │
└──────────────────────────────────────────────────────────────────────────┘
          ▲  HTTPS/JSON (账号、设备公钥、连接参数；私钥永不上传)
          │
   ┌──────┴───────┐   ┌──────────────┐   ┌──────────────┐
   │ Windows 客户端 │   │ Linux 客户端  │   │ Android 客户端 │
   └──────────────┘   └──────────────┘   └──────────────┘
```

**核心安全设计**：WireGuard 密钥对在客户端本地生成，私钥只保存在本机（桌面端用系统 `safeStorage` 加密，Android 保存在应用私有目录），服务器只保存公钥；解绑设备时后端立即 `wg set ... remove` 吊销该节点。

## 2. 截图

| 管理后台（中文） | 管理后台（English） |
| --- | --- |
| ![概览](docs/screenshots/admin-overview.png) | ![Overview](docs/screenshots/admin-en-overview.png) |
| ![用户管理](docs/screenshots/admin-users.png) | ![Users](docs/screenshots/admin-en-users.png) |
| ![网关配置](docs/screenshots/admin-server.png) | ![Gateway](docs/screenshots/admin-en-server.png) |

| 桌面客户端（中文） | 桌面客户端（English） |
| --- | --- |
| ![登录](docs/screenshots/desktop-login.png) | ![Sign in](docs/screenshots/desktop-en-login.png) |
| ![已连接](docs/screenshots/desktop-connected-traffic.png) | ![Connected](docs/screenshots/desktop-en-connected.png) |
| ![设备列表](docs/screenshots/desktop-devices-bound.png) | ![Devices](docs/screenshots/desktop-en-devices.png) |
| ![运行日志](docs/screenshots/desktop-logs.png) | ![Logs](docs/screenshots/desktop-en-logs.png) |

更多截图见 `docs/screenshots/`（含管理后台 6 个页面、桌面端 4 个页面的中英两套）。

## 2.1 设计语言与国际化

**简洁高级的视觉**：统一的克制浅色体系——深墨色侧栏（`#0A0C11`）配中性浅灰画布（`#F5F6F8`）、1px 发丝描边卡片、克制的圆角（9–16px）与极轻投影；仅用一种主色（`#2E5BFF`）承担强调，状态色（绿 / 琥珀 / 红）只用于语义标签；大留白 + 13–14px 正文、-0.01em 标题字距、表格与统计数字等宽对齐；导航与操作图标全部为统一线宽的线性 SVG，滚动条也做了细样式处理。

**国际化（zh-CN / en-US）**：
- 管理后台与桌面客户端右上角都有 `中 | EN` 分段开关，切换后整页即时重渲染并持久化（后台存 `localStorage`，桌面端同时同步主进程托盘菜单语言）；首次启动按系统语言自动选择；
- 桌面客户端主进程的日志与客户端错误改为「code + params」结构，由渲染层按语言翻译（同一个日志条目在中文界面显示中文、英文界面显示英文，见上方日志截图对照）；后端返回的业务提示暂为中文（见「已知限制」）；
- Android 客户端界面文案目前为中文，尚未接入多语言资源（可后续在 `res/values-en/` 补齐）。

## 3. 本地快速体验（模拟模式，5 分钟）

> 本机没有 WireGuard 时，桌面客户端会自动进入「模拟隧道」模式：界面、登录、设备绑定、心跳、流量统计全部可用，只是不会真的创建系统网络接口。安装 WireGuard 后重启客户端自动切换为真实隧道。

### 3.1 启动后端

```bash
cd server
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
# Windows 也可直接双击 run.bat；Linux 用 ./run.sh
```

- 管理后台：<http://127.0.0.1:8000/admin/>
- 默认管理员：`admin@example.com` / `Admin@123456`（由 `VPN_ADMIN_EMAIL` / `VPN_ADMIN_PASSWORD` 决定，首次建库写入）
- 接口文档：<http://127.0.0.1:8000/api/docs>

### 3.2 启动桌面客户端

```bash
cd desktop
npm install          # 国内网络如 Electron 下载慢，可先设置 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm start            # 或 npm run dev
```

1. 服务器地址填 `http://127.0.0.1:8000`，登录或在客户端内注册新账号；
2. 「设备」页点击 **绑定此电脑**（本机生成密钥对并登记公钥）；
3. 回到「连接」页点击圆形电源按钮 → 状态变为「已连接」；
4. 管理后台「概览 / 设备与节点」可看到该设备在线状态与流量（模拟模式下每 30 秒心跳累加演示流量）。

## 4.0 一键部署（自建服务器，推荐）

在一台全新的 Ubuntu / Debian（systemd、root）上，进入本项目后执行：

```bash
sudo bash server/install.sh
```

脚本自动完成：

1. `apt-get` 安装 `wireguard-tools`、`python3-venv`、`python3-pip`、`nginx` 等
2. 生成 WireGuard 服务端密钥，写 `/etc/wireguard/wg0.conf`（`10.66.0.1/24`、`ListenPort 51820`、开启 `ip_forward`、`PostUp/PostDown` 做 `FORWARD` 放行 + 对默认出口网卡 `MASQUERADE`），`systemctl enable --now wg-quick@wg0`
3. 把 `server/` 部署到 `/opt/intravpn/server`，建 venv 安装 `requirements.txt`，生成 `.env`（随机 JWT 密钥、随机 16 位管理员密码只在首次打印、`VPN_WG_DRIVER=linux`、endpoint / 服务端公钥）
4. 安装并启动 `intravpn.service`（`After=wg-quick@wg0`，`Restart=always`，仅监听 `127.0.0.1:18000`）
5. 配置 nginx：无域名时在 `:8000` 提供 HTTP 反代；带 `--domain` 时提供 HTTPS（复用已有 Let's Encrypt 证书 / `--tls-cert --tls-key` / `--acme-email` 现场签发），`--https-port 8444` 可走非标准 HTTPS 端口（运营商封 443 时）
6. 若 `ufw` 处于启用状态，放行 `<wg-port>/udp` 与面板端口
7. 打印管理后台地址、管理员账号密码、客户端登录用服务器地址、WireGuard endpoint 与公钥

常用示例：

```bash
# 域名 + 自动申请证书（需 80 端口可从公网访问做 ACME）
sudo bash server/install.sh --domain vpn.example.com --acme-email you@example.com

# 复用已有证书 + 非标准 HTTPS 端口（例如运营商封了 80/443）
sudo bash server/install.sh --domain vpn.example.com --https-port 8444 --http-port 0 \
  --tls-cert /etc/letsencrypt/live/vpn.example.com/fullchain.pem \
  --tls-key  /etc/letsencrypt/live/vpn.example.com/privkey.pem

# 允许客户端额外访问网关所在内网（分流模式 = VPN 网段 + 追加网段）
sudo bash server/install.sh --domain vpn.example.com --allowed-ips 192.168.1.0/24

# 不要 nginx，后端直接监听 0.0.0.0:8000
sudo bash server/install.sh --no-nginx

# 升级（保留 .env / 数据 / 密钥）与卸载
sudo bash server/install.sh --uninstall [--purge]
```

全部参数（`--wg-port`、`--endpoint`、`--subnet`、`--egress-iface`、`--admin-email`、`--admin-password`、`--install-dir`、`--data-dir`、`--pip-index` 等）见 `bash server/install.sh --help`。重复运行是幂等的：已有 `.env` 的 JWT 密钥 / 管理员密码 / 数据会保留；`--endpoint` / `--domain` / `--allowed-ips` 等显式参数会更新 `.env` 并重启后端。

> 说明：脚本写入的管理员密码只在**首次建库**时生效，之后以数据库为准（可在管理后台修改）。
> 运营商封 80/443 入站时，推荐 `--https-port 8444` 这类非标准端口；WireGuard 走 UDP `51820`（`--wg-port` 可改）。云服务器安全组 / 防火墙需放行对应 UDP 与 TCP 端口。

---

## 4. 生产部署（Linux 网关 + 真实 WireGuard）

### 4.1 网关机准备

```bash
sudo apt install wireguard wireguard-tools          # Debian/Ubuntu
# 或 yum install wireguard-tools                    # RHEL/CentOS 8+

cd /etc/wireguard
wg genkey | tee server.key | wg pubkey > server.pub
chmod 600 server.key

cat > /etc/wireguard/wg0.conf <<EOF
[Interface]
Address = 10.66.0.1/24
ListenPort = 51820
PrivateKey = $(cat server.key)
# 转发：允许客户端访问内网 / 出公网（按实际网卡名修改 eth0）
PostUp   = iptables -A FORWARD -i wg0 -j ACCEPT; iptables -t nat -A POSTROUTING -o eth0 -j MASQUERADE
PostDown = iptables -D FORWARD -i wg0 -j ACCEPT; iptables -t nat -D POSTROUTING -o eth0 -j MASQUERADE
EOF

echo 'net.ipv4.ip_forward=1' | sudo tee /etc/sysctl.d/99-wireguard.conf
sudo sysctl --system
sudo systemctl enable --now wg-quick@wg0
wg show wg0 public-key                                # 记下服务端公钥
```

> 对等端（客户端）不需要写进 `wg0.conf`：后端启动时会把数据库里所有有效设备同步进 `wg0`，新绑定/解绑时实时 `wg set wg0 peer ... allowed-ips <ip>/32` 增删。因此不要开启 `SaveConfig`。

### 4.2 启动后端（与网关同机，root 或具备 `wg` 执行权限）

```bash
cd server
python -m pip install -r requirements.txt
export VPN_WG_DRIVER=linux                  # auto 也会在检测到 wg 时选 linux
export VPN_WG_INTERFACE=wg0
export VPN_WG_ENDPOINT=vpn.example.com:51820
export VPN_WG_SERVER_PUBLIC_KEY=$(wg show wg0 public-key)
export VPN_JWT_SECRET=$(openssl rand -base64 48)
export VPN_ADMIN_PASSWORD='换成强密码'
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

完整环境变量说明见 `server/.env.example`。

systemd 示例（`/etc/systemd/system/intravpn.service`）：

```ini
[Unit]
Description=IntraVPN backend
After=network-online.target wg-quick@wg0.service
Wants=wg-quick@wg0.service

[Service]
WorkingDirectory=/opt/intravpn/server
EnvironmentFile=/opt/intravpn/server/.env
ExecStart=/usr/bin/python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8000
Restart=always
User=root

[Install]
WantedBy=multi-user.target
```

### 4.3 管理后台配置

首次登录后到「网关配置」核对：**对外地址**（`域名:端口`，客户端用它连接）、**服务端公钥**、**DNS**（一般填 `10.66.0.1`）、监听端口；「注册策略」里可关闭自助注册或开启邀请制。云服务器安全组 / 防火墙需放行 `51820/udp` 与管理后台端口。

**分流与全局代理**：客户端「设置 → 路由模式」可选「仅内网网段」（默认把 `10.66.0.0/24` 交给 VPN；设置 `VPN_WG_ALLOWED_IPS`（或部署脚本 `--allowed-ips`）后下发给客户端的分流 AllowedIPs = `10.66.0.0/24` + 追加网段，如 `192.168.1.0/24`）或「全局代理」（`0.0.0.0/0, ::/0`，需网关开启转发与 NAT）。

### 4.4 桌面客户端打包

```bash
cd desktop
npm install
npm run dist:win      # Windows：NSIS 安装包 + 便携版，产物在 dist/
npm run dist:linux    # Linux：AppImage + deb
```

- Windows 真实隧道依赖本机已安装的 **WireGuard for Windows**（`C:\Program Files\WireGuard\wireguard.exe`），连接/断开时会弹出 UAC 授权；
- Linux 真实隧道依赖 `wireguard-tools`，通过 `pkexec`（无则 `sudo -n`）写入 `/etc/wireguard/IntraVPN.conf` 并执行 `wg-quick up/down`；
- 强制模拟：设置环境变量 `INTRANET_VPN_FORCE_MOCK=1` 或启动参数 `--mock`。

### 4.5 Android 客户端

1. 用 Android Studio（推荐 Ladybug 及以上，JDK 17）打开 `android/` 目录，等待 Gradle 同步（首次会下载 AGP 8.4.2 / Kotlin 1.9.24 / WireGuard tunnel 库）；也可以直接命令行构建（已带 Gradle 8.7 Wrapper，需设置 `ANDROID_HOME` 或 `android/local.properties` 的 `sdk.dir`）：

   ```bash
   cd android && ./gradlew assembleDebug        # 产物：app/build/outputs/apk/debug/app-debug.apk
   ```
2. 直接 Run 到真机或模拟器；模拟器访问本机后端时服务器地址用默认的 `http://10.0.2.2:8000`，真机改为电脑局域网 IP；
3. 首次连接会弹出系统「VPN 连接请求」授权框，允许后由 `GoBackend`（wireguard-go）建立隧道，状态栏出现 VPN 钥匙图标。

说明：`android/` 目录是完整可导入的 Gradle 工程，含 Gradle 8.7 Wrapper，已通过 `./gradlew assembleDebug` 实际编译出 debug APK（未在真机/模拟器上安装运行）；生产环境请把服务器地址改为 HTTPS（清单里为方便本地调试开启了 `usesCleartextTraffic`）。

## 5. 目录结构

```
内网访问vpn软件/
├── server/                    后端 + 管理后台
│   ├── app/
│   │   ├── main.py            FastAPI 入口、静态后台挂载
│   │   ├── config.py          环境变量配置
│   │   ├── db.py              SQLite 建表 / 种子 / 审计
│   │   ├── security.py        bcrypt + JWT
│   │   ├── wg.py              WireGuard 驱动（LinuxWGDriver / MockDriver）
│   │   ├── services.py        IP 分配、设备注册/吊销、连接参数下发
│   │   ├── deps.py            登录态 / 管理员校验
│   │   ├── routers/           auth.py / devices.py / admin.py
│   │   └── static/admin/      管理后台（index.html + style.css + app.js）
│   ├── tests/                 pytest 接口测试（7 项）
│   ├── requirements.txt  run.bat  run.sh  .env.example
├── desktop/                   Electron 桌面客户端
│   ├── main.js                主进程：会话、设备、隧道控制、托盘、轮询心跳
│   ├── preload.js             contextBridge 暴露 window.vpn
│   ├── lib/wireguard.js       X25519 密钥、配置生成、Windows/Linux/mock 后端
│   ├── lib/store.js           本地 JSON 存储
│   ├── src/                   渲染进程（index.html / style.css / app.js）
│   ├── assets/                图标
│   └── test/wireguard.test.js Node 单元测试（4 项）
├── android/                   Android 客户端 Gradle 工程（Kotlin）
└── docs/screenshots/          实测截图
```

## 6. 接口一览（`/api/v1`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/auth/register` | 注册（受注册开关 / 邀请码约束），返回 JWT |
| POST | `/auth/login` | 登录，返回 JWT（7 天有效，`VPN_TOKEN_TTL_HOURS` 可调） |
| GET | `/auth/me` | 当前用户、设备数、流量汇总 |
| POST | `/auth/password` | 修改密码 |
| GET | `/devices` | 我的有效设备（含在线状态、rx/tx） |
| POST | `/devices` | 绑定设备：`{name, platform, public_key}` → 分配 IP 并下发连接参数 |
| GET | `/devices/{id}/connection` | 获取连接参数（地址、网关公钥、endpoint、allowed_ips） |
| POST | `/devices/{id}/heartbeat` | 心跳（保持在线、模拟模式累加流量） |
| DELETE | `/devices/{id}` | 解绑并立即从网关移除对等端 |
| GET | `/health` | 健康检查与网关驱动状态 |
| GET/POST/PATCH/DELETE | `/admin/users...` | 用户列表/新建/禁用/改角色/重置密码/删除 |
| GET/DELETE | `/admin/devices...` | 全部设备 / 强制解绑 |
| GET/PUT | `/admin/server` | 网关参数（名称、对外地址、端口、公钥、DNS） |
| GET/PUT | `/admin/settings` | 注册开关、邀请制开关 |
| GET/POST/DELETE | `/admin/invites...` | 邀请码生成（次数、有效期）/ 作废 |
| GET | `/admin/overview` | 概览统计、在线设备、流量排行、驱动状态 |
| GET | `/admin/audit` | 审计日志（登录、绑定/解绑、后台操作） |

## 7. 测试

```bash
cd server && python -m pytest tests -q          # 8 passed
cd desktop && node --test test/wireguard.test.js  # 4 passed
```

桌面端完整流程（登录 → 绑定此电脑 → 连接 → 心跳流量 → 断开）已在本机通过 CDP 自动化实测，截图即来自该次运行。

## 8. 已知限制与后续可做

- 仅支持单个 WireGuard 网关（`servers` 表结构预留了扩展位）；多网关/多节点需要扩展分配逻辑与客户端选路；
- 管理后台的网关配置改动只影响**之后新绑定**的设备，已绑定设备重新连接时会通过 `/connection` 拿到最新参数（桌面端每次连接都会拉取）；
- 没有找回密码邮件流程，由管理员在后台重置；后台管理员账号本身也可在「用户管理」里改密码；
- 国际化覆盖管理后台与桌面客户端全部界面文案；后端 API 返回的错误提示（`detail`）仍为中文，Android 客户端文案也暂为中文；
- Android 端私钥保存在应用私有 `SharedPreferences`，如需更强保护可接入 Android Keystore / EncryptedSharedPreferences；
- 流量统计在模拟模式下为演示数据，真实模式下来自网关 `wg show wg0 dump` 的累计值；暂无配额/限速/到期时间功能。

## 9. 许可证

[MIT](LICENSE) © 2026 NEXUS-desig
