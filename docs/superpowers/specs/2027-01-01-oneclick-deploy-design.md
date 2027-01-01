# IntraVPN 自建服务器一键部署脚本设计

- 日期：2027-01-01
- 范围：在现有 IntraVPN（server/ + desktop/ + android/）基础上补齐「自建服务器」的一键部署能力（`server/install.sh`），并在真实服务器上实机部署 + 真握手验证。

## 目标

- 全新 Ubuntu/Debian（systemd、root）一条命令装好：WireGuard 网关（wg0 + 转发/NAT）+ IntraVPN 后端（FastAPI，venv）+ systemd + 管理后台入口（nginx，可选复用已有 Let's Encrypt 证书走非标准 HTTPS 端口 + 可选自动签发）+ 防火墙放行 + 打印全部接入信息。
- 幂等：重复执行保留 `.env`（JWT 密钥 / 管理员密码 / 数据）、已有 WireGuard 密钥和应用数据；重新生成配置后自动重启服务并同步对等端。
- 支持 `--uninstall [--purge]`。

## 参数

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `--wg-port` | 51820 | WireGuard 监听 UDP 端口 |
| `--endpoint` | 自动 | 客户端连接用的 `host:port`；默认 `--domain:--wg-port` 或探测公网 IPv4 |
| `--subnet` | 10.66.0.0/24 | VPN 网段（网关取第一个主机地址，如 10.66.0.1） |
| `--allowed-ips` | 空 | 分流模式追加网段（如 `192.168.1.0/24`），写入 `VPN_WG_ALLOWED_IPS` |
| `--domain` | 空 | 填写后启用 nginx HTTPS（证书取自 `--tls-cert/--tls-key`、`/etc/letsencrypt/live/<domain>/` 或 `--acme-email` 现场签发） |
| `--https-port` | 443 | HTTPS 监听端口；运营商封 443 时可用 8444 等（复用已有证书） |
| `--http-port` | 80 | 域名模式下 HTTP→HTTPS 跳转端口；0 关闭 |
| `--tls-cert` / `--tls-key` | 空 | 指定已有证书（如 `/etc/letsencrypt/live/<domain>/fullchain.pem`） |
| `--acme-email` | 空 | 没有现成证书时用 certbot（`--nginx`）签发 |
| `--panel-port` | 8000 | 无域名时 nginx（或 `--no-nginx` 时后端）对外 HTTP 端口 |
| `--no-nginx` | 关 | 不安装/配置 nginx，后端直接监听 `0.0.0.0:panel-port` |
| `--egress-iface` | 自动 | NAT 出口网卡（默认取 `ip route show default` 的 dev） |
| `--admin-email` / `--admin-password` | admin@example.com / 随机 16 位 | 仅首次建库生效（写入 `.env`） |
| `--install-dir` / `--data-dir` | `/opt/intravpn` / `/var/lib/intravpn` | 程序目录（含 venv、server/.env）/ 数据目录（SQLite） |
| `--pip-index` | 空 | 指定 PyPI 镜像；不指定先试默认源，失败自动回退清华镜像 |
| `--uninstall [--purge]` | | 停止并移除服务 / nginx 站点 / wg0；`--purge` 同时删除数据目录与 WireGuard 密钥 |

## 实现要点

- 内部端口：nginx 反代到 `127.0.0.1:18000`（uvicorn），避免与常见 8000 冲突；`--no-nginx` 时 uvicorn 直接 `0.0.0.0:<panel-port>`。
- WireGuard：密钥存 `/etc/wireguard/intravpn.key(.pub)`；渲染 `/etc/wireguard/wg0.conf`（`Address=<gw>/24`、`ListenPort`、`PrivateKey`、`PostUp/PostDown` 做 `FORWARD` 放行 + `MASQUERADE`，`SaveConfig=false`）；`net.ipv4.ip_forward=1` 写 `/etc/sysctl.d/99-intravpn.conf`；`systemctl enable --now wg-quick@wg0`；配置变更时重启 wg-quick 并重启后端重新同步对等端。
- `.env` 由内嵌 Python 读写（`KEY=VALUE`，systemd EnvironmentFile 直接可用）：`VPN_WG_DRIVER=linux`、`VPN_WG_INTERFACE=wg0`、`VPN_WG_SERVER_PUBLIC_KEY`、`VPN_WG_ENDPOINT`、`VPN_DATA_DIR`/`VPN_DB_PATH`、随机 `VPN_JWT_SECRET` 等；保留已有密钥/密码。
- nginx：`X-Forwarded-For` 用 `$remote_addr` 覆盖（后端 `deps.client_ip` 取 XFF 第一项做审计）；`client_max_body_size 8m`。绑定 80/443 时移除 `sites-enabled/default`。
- 防火墙：仅当 `ufw` 处于 active 时 `ufw allow <wg-port>/udp` 与对外端口 TCP。
- 输出：管理后台 URL、管理员账号/（新生成的）密码、客户端登录用服务器地址、WireGuard endpoint 与公网 IP、常用运维命令。

## 验证

- 实机部署：`--domain vpn.example.com --https-port 8444 --http-port 0 --tls-cert .../fullchain.pem --tls-key .../privkey.pem --endpoint vpn.example.com:51820`（复用已有证书 + 非标准 HTTPS 端口）；检查 `wg show wg0`、`ss -ulnp | grep 51820`、`https://vpn.example.com:8444/api/v1/health`（`driver=linux`）、后台页面 200；重复执行验证幂等（保留 `.env` 密钥/密码/数据）。
- API 流程：管理员登录 → 用另一台 Linux 客户端机生成的公钥绑定设备 → `wg show wg0` 出现该 peer，连接参数中分流 `allowed_ips` 为「VPN 网段 + 追加内网网段」。
- 真握手：在客户端机临时安装 `wireguard-tools` 并建临时接口连服务端，`wg show` 有 handshake、`ping 10.66.0.1` 通、经隧道访问服务端所在内网地址成功、后台设备显示在线/流量；测完拆除临时接口并卸载 wireguard-tools，删除测试设备。
