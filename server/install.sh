#!/usr/bin/env bash
# IntraVPN one-click self-hosted server installer (Ubuntu / Debian, systemd).
#
# What it does:
#   1. Installs WireGuard tools + Python venv (+ nginx) via apt-get
#   2. Creates a WireGuard gateway interface (default wg0, 10.66.0.1/24, udp/51820)
#      with IPv4 forwarding + NAT (MASQUERADE) to the default egress interface
#   3. Deploys the IntraVPN backend (FastAPI) into /opt/intravpn with a venv,
#      writes /opt/intravpn/server/.env (random JWT secret + admin password)
#   4. Installs and starts the systemd unit intravpn.service (After=wg-quick@wg0)
#   5. Configures nginx: HTTP proxy (no domain) OR HTTPS reverse proxy with
#      --domain (reuses existing Let's Encrypt cert, --tls-cert/--tls-key, or
#      issues one with certbot via --acme-email). --https-port lets you use a
#      non-standard port (e.g. 8444) when the ISP blocks 443.
#   6. Opens ufw (only if ufw is active): <wg-port>/udp and the panel port
#   7. Prints the admin URL, credentials, client server URL and WireGuard endpoint
#
# Usage (from a checkout, as root):
#   sudo bash server/install.sh
#   sudo bash server/install.sh --domain vpn.example.com --acme-email you@example.com
#   sudo bash server/install.sh --domain vpn.example.com --https-port 8444 \
#        --http-port 0 --tls-cert /etc/letsencrypt/live/vpn.example.com/fullchain.pem \
#        --tls-key /etc/letsencrypt/live/vpn.example.com/privkey.pem
#   sudo bash server/install.sh --uninstall [--purge]
set -euo pipefail

WG_PORT=51820
WG_IFACE="wg0"
SUBNET="10.66.0.0/24"
ENDPOINT=""
ALLOWED_IPS=""
EGRESS_IFACE=""

DOMAIN=""
HTTPS_PORT=443
HTTP_PORT=80
TLS_CERT=""
TLS_KEY=""
ACME_EMAIL=""
PANEL_PORT=8000
NO_NGINX=0

ADMIN_EMAIL=""
ADMIN_PASSWORD=""

INSTALL_DIR="/opt/intravpn"
DATA_DIR="/var/lib/intravpn"
INTERNAL_PORT=18000
PIP_INDEX=""

ACTION="install"
PURGE=0

SERVICE_NAME="intravpn"
NGINX_SITE="intravpn.conf"

# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------
log()  { printf '\033[1;38;5;208m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[33mwarning:\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }

usage() {
  sed -n '2,40p' "$0" | sed 's/^# \{0,1\}//'
  cat <<'EOF'

Options:
  --wg-port PORT        WireGuard UDP listen port (default 51820)
  --endpoint HOST:PORT  Address clients connect to (default: <domain>:<wg-port> or <public-ip>:<wg-port>)
  --subnet CIDR         VPN subnet (default 10.66.0.0/24; gateway = first host)
  --allowed-ips LIST    Extra split-tunnel networks, e.g. "192.168.1.0/24,192.168.2.0/24"
  --egress-iface IFACE  Interface used for NAT MASQUERADE (default: default-route device)
  --domain DOMAIN       Enable nginx HTTPS for this domain (cert from --tls-cert/--tls-key,
                        /etc/letsencrypt/live/<domain>/, or issued via --acme-email)
  --https-port PORT     HTTPS listen port (default 443; e.g. 8444 when 443 is blocked)
  --http-port PORT      HTTP->HTTPS redirect port in domain mode (default 80; 0 = disabled)
  --tls-cert PATH       Existing certificate fullchain.pem (with --tls-key)
  --tls-key PATH        Existing certificate privkey.pem
  --acme-email EMAIL    Issue a Let's Encrypt cert with certbot --nginx when no cert exists
  --panel-port PORT     External HTTP port when no domain / --no-nginx (default 8000)
  --no-nginx            Do not install/configure nginx; backend listens on 0.0.0.0:<panel-port>
  --admin-email EMAIL   Initial admin email (default admin@example.com; first init only)
  --admin-password PW   Initial admin password (default random 16 chars; first init only)
  --install-dir DIR     Program/venv/.env directory (default /opt/intravpn)
  --data-dir DIR        Database/data directory (default /var/lib/intravpn)
  --pip-index URL       PyPI index URL (default: try PyPI, fallback Tsinghua mirror)
  --uninstall           Stop and remove the service, nginx site, wg0 config and program files
  --purge               With --uninstall: also delete data dir and WireGuard keys
  -h, --help            Show this help
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --wg-port)       WG_PORT="${2:-}"; shift 2 ;;
    --wg-port=*)     WG_PORT="${1#*=}"; shift ;;
    --endpoint)      ENDPOINT="${2:-}"; shift 2 ;;
    --endpoint=*)    ENDPOINT="${1#*=}"; shift ;;
    --subnet)        SUBNET="${2:-}"; shift 2 ;;
    --subnet=*)      SUBNET="${1#*=}"; shift ;;
    --allowed-ips)   ALLOWED_IPS="${2:-}"; shift 2 ;;
    --allowed-ips=*) ALLOWED_IPS="${1#*=}"; shift ;;
    --egress-iface)  EGRESS_IFACE="${2:-}"; shift 2 ;;
    --egress-iface=*) EGRESS_IFACE="${1#*=}"; shift ;;
    --domain)        DOMAIN="${2:-}"; shift 2 ;;
    --domain=*)      DOMAIN="${1#*=}"; shift ;;
    --https-port)    HTTPS_PORT="${2:-}"; shift 2 ;;
    --https-port=*)  HTTPS_PORT="${1#*=}"; shift ;;
    --http-port)     HTTP_PORT="${2:-}"; shift 2 ;;
    --http-port=*)   HTTP_PORT="${1#*=}"; shift ;;
    --tls-cert)      TLS_CERT="${2:-}"; shift 2 ;;
    --tls-cert=*)    TLS_CERT="${1#*=}"; shift ;;
    --tls-key)       TLS_KEY="${2:-}"; shift 2 ;;
    --tls-key=*)     TLS_KEY="${1#*=}"; shift ;;
    --acme-email)    ACME_EMAIL="${2:-}"; shift 2 ;;
    --acme-email=*)  ACME_EMAIL="${1#*=}"; shift ;;
    --panel-port)    PANEL_PORT="${2:-}"; shift 2 ;;
    --panel-port=*)  PANEL_PORT="${1#*=}"; shift ;;
    --no-nginx)      NO_NGINX=1; shift ;;
    --admin-email)   ADMIN_EMAIL="${2:-}"; shift 2 ;;
    --admin-email=*) ADMIN_EMAIL="${1#*=}"; shift ;;
    --admin-password) ADMIN_PASSWORD="${2:-}"; shift 2 ;;
    --admin-password=*) ADMIN_PASSWORD="${1#*=}"; shift ;;
    --install-dir)   INSTALL_DIR="${2:-}"; shift 2 ;;
    --install-dir=*) INSTALL_DIR="${1#*=}"; shift ;;
    --data-dir)      DATA_DIR="${2:-}"; shift 2 ;;
    --data-dir=*)    DATA_DIR="${1#*=}"; shift ;;
    --pip-index)     PIP_INDEX="${2:-}"; shift 2 ;;
    --pip-index=*)   PIP_INDEX="${1#*=}"; shift ;;
    --uninstall)     ACTION="uninstall"; shift ;;
    --purge)         PURGE=1; shift ;;
    -h|--help)       usage; exit 0 ;;
    *) die "Unknown option: $1 (see --help)" ;;
  esac
done

for v in "$WG_PORT" "$HTTPS_PORT" "$HTTP_PORT" "$PANEL_PORT" "$INTERNAL_PORT"; do
  case "$v" in ''|*[!0-9]*) die "invalid port: '$v'" ;; esac
done
DOMAIN="$(printf '%s' "$DOMAIN" | tr 'A-Z' 'a-z')"

# ---------------------------------------------------------------------------
# uninstall
# ---------------------------------------------------------------------------
if [ "$ACTION" = "uninstall" ]; then
  [ "$(id -u)" -eq 0 ] || die "Please run as root (sudo)"
  log "Stopping IntraVPN services"
  systemctl disable --now "$SERVICE_NAME" >/dev/null 2>&1 || true
  rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
  systemctl daemon-reload >/dev/null 2>&1 || true

  if [ -f "/etc/nginx/sites-available/${NGINX_SITE}" ] || [ -f "/etc/nginx/conf.d/${NGINX_SITE}" ]; then
    rm -f "/etc/nginx/sites-enabled/${NGINX_SITE}" "/etc/nginx/sites-available/${NGINX_SITE}" "/etc/nginx/conf.d/${NGINX_SITE}"
    if nginx -t >/dev/null 2>&1; then systemctl reload nginx >/dev/null 2>&1 || true; fi
  fi

  log "Removing WireGuard interface ${WG_IFACE}"
  systemctl disable --now "wg-quick@${WG_IFACE}" >/dev/null 2>&1 || true
  rm -f "/etc/wireguard/${WG_IFACE}.conf" "/etc/sysctl.d/99-intravpn.conf"
  if [ "$PURGE" = 1 ]; then
    rm -f /etc/wireguard/intravpn.key /etc/wireguard/intravpn.pub
    rm -rf "$DATA_DIR"
    log "Removed data dir $DATA_DIR and WireGuard keys"
  fi
  rm -rf "$INSTALL_DIR"
  echo "IntraVPN uninstalled."
  [ "$PURGE" = 1 ] || echo "(Data kept in $DATA_DIR; add --purge to delete it.)"
  exit 0
fi

# ---------------------------------------------------------------------------
# preflight
# ---------------------------------------------------------------------------
[ "$(id -u)" -eq 0 ] || die "Please run as root: sudo bash $0"
have apt-get || die "This installer supports Debian/Ubuntu (apt-get) only."
if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  case "${ID:-}" in ubuntu|debian) ;; *) warn "Untested distribution: ${PRETTY_NAME:-unknown}" ;; esac
fi
have systemctl || die "systemd is required."
have python3 || die "python3 not found (apt-get install python3)"
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' \
  || die "Python 3.10+ is required (found $(python3 -V 2>&1))"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ -f "$SCRIPT_DIR/app/main.py" ] && [ -f "$SCRIPT_DIR/requirements.txt" ] \
  || die "install.sh must live inside the server/ directory of the IntraVPN project (app/main.py not found in $SCRIPT_DIR)"

INSTALL_DIR="${INSTALL_DIR%/}"
DATA_DIR="${DATA_DIR%/}"
SERVER_DIR="$INSTALL_DIR/server"
VENV_DIR="$INSTALL_DIR/venv"
ENV_FILE="$SERVER_DIR/.env"
WG_DIR="/etc/wireguard"
WG_CONF="$WG_DIR/${WG_IFACE}.conf"
WG_KEY="$WG_DIR/intravpn.key"
WG_PUB="$WG_DIR/intravpn.pub"

# ---------------------------------------------------------------------------
# packages
# ---------------------------------------------------------------------------
APT_PKGS=(wireguard-tools python3-venv python3-pip iptables curl ca-certificates iproute2)
[ "$NO_NGINX" = 1 ] || APT_PKGS+=(nginx)
log "Installing packages: ${APT_PKGS[*]}"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1
apt-get update -qq </dev/null || warn "apt-get update failed; trying install with existing lists"
apt-get install -y -qq "${APT_PKGS[@]}" </dev/null || die "apt-get install failed"
if [ "$NO_NGINX" = 0 ] && [ -n "$DOMAIN" ] && [ -z "$TLS_CERT" ] \
   && [ ! -f "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" ] && [ -n "$ACME_EMAIL" ]; then
  log "Installing certbot"
  apt-get install -y -qq certbot </dev/null || die "failed to install certbot"
fi
have wg || die "wg command still missing after install"
have nginx || [ "$NO_NGINX" = 1 ] || die "nginx missing after install"

# ---------------------------------------------------------------------------
# WireGuard gateway
# ---------------------------------------------------------------------------
GW_IP="$(python3 -c 'import ipaddress,sys; print(next(ipaddress.ip_network(sys.argv[1], strict=False).hosts()))' "$SUBNET")" \
  || die "invalid --subnet: $SUBNET"
if [ -z "$EGRESS_IFACE" ]; then
  EGRESS_IFACE="$(ip -4 route show default 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="dev"){print $(i+1); exit}}')"
fi
[ -n "$EGRESS_IFACE" ] || EGRESS_IFACE="eth0"

mkdir -p "$WG_DIR"
chmod 700 "$WG_DIR"
if [ ! -s "$WG_KEY" ]; then
  log "Generating WireGuard server key pair"
  ( umask 077; wg genkey > "$WG_KEY" )
  wg pubkey < "$WG_KEY" > "$WG_PUB"
  chmod 600 "$WG_KEY"
  chmod 644 "$WG_PUB"
fi
SERVER_PUBKEY="$(cat "$WG_PUB")"
[ -n "$SERVER_PUBKEY" ] || die "failed to read WireGuard public key"

log "Configuring WireGuard gateway ${WG_IFACE} (${GW_IP}/24, udp/${WG_PORT}, NAT via ${EGRESS_IFACE})"
TMP_WG="$(mktemp)"
cat > "$TMP_WG" <<EOF
# Managed by IntraVPN server/install.sh
[Interface]
Address = ${GW_IP}/24
ListenPort = ${WG_PORT}
PrivateKey = $(cat "$WG_KEY")
SaveConfig = false
PostUp = iptables -A FORWARD -i ${WG_IFACE} -j ACCEPT; iptables -A FORWARD -o ${WG_IFACE} -j ACCEPT; iptables -t nat -A POSTROUTING -o ${EGRESS_IFACE} -j MASQUERADE
PostDown = iptables -D FORWARD -i ${WG_IFACE} -j ACCEPT; iptables -D FORWARD -o ${WG_IFACE} -j ACCEPT; iptables -t nat -D POSTROUTING -o ${EGRESS_IFACE} -j MASQUERADE
EOF
WG_CHANGED=0
if [ ! -f "$WG_CONF" ] || ! cmp -s "$TMP_WG" "$WG_CONF"; then
  install -m 600 "$TMP_WG" "$WG_CONF"
  WG_CHANGED=1
fi
rm -f "$TMP_WG"

echo 'net.ipv4.ip_forward = 1' > /etc/sysctl.d/99-intravpn.conf
sysctl -q -p /etc/sysctl.d/99-intravpn.conf >/dev/null 2>&1 || sysctl -q -w net.ipv4.ip_forward=1 || warn "failed to enable ip_forward"

systemctl enable "wg-quick@${WG_IFACE}" >/dev/null 2>&1 || true
if [ "$WG_CHANGED" = 1 ] || ! systemctl is-active --quiet "wg-quick@${WG_IFACE}"; then
  systemctl restart "wg-quick@${WG_IFACE}" || die "failed to start wg-quick@${WG_IFACE}: $(systemctl status wg-quick@${WG_IFACE} --no-pager -l 2>&1 | tail -5)"
fi
wg show "$WG_IFACE" public-key >/dev/null 2>&1 || die "WireGuard interface ${WG_IFACE} is not up"

# ---------------------------------------------------------------------------
# backend source + venv
# ---------------------------------------------------------------------------
log "Deploying IntraVPN backend to ${SERVER_DIR}"
mkdir -p "$SERVER_DIR" "$DATA_DIR"
chmod 700 "$DATA_DIR"
tar -C "$SCRIPT_DIR" \
  --exclude='./data' --exclude='./.env' --exclude='__pycache__' --exclude='*.pyc' \
  --exclude='./tests' -cf - . | tar -C "$SERVER_DIR" -xf -

if [ ! -x "$VENV_DIR/bin/python" ]; then
  log "Creating virtualenv ${VENV_DIR}"
  python3 -m venv "$VENV_DIR" || die "failed to create venv"
fi
"$VENV_DIR/bin/python" -m pip install -q --disable-pip-version-check --upgrade pip </dev/null >/dev/null 2>&1 || true
if [ -n "$PIP_INDEX" ]; then
  log "Installing Python dependencies (index: ${PIP_INDEX})"
  "$VENV_DIR/bin/python" -m pip install -q --disable-pip-version-check -i "$PIP_INDEX" -r "$SERVER_DIR/requirements.txt" </dev/null \
    || die "pip install failed"
else
  log "Installing Python dependencies"
  if ! "$VENV_DIR/bin/python" -m pip install -q --disable-pip-version-check -r "$SERVER_DIR/requirements.txt" </dev/null; then
    warn "default PyPI failed; retrying with Tsinghua mirror"
    "$VENV_DIR/bin/python" -m pip install -q --disable-pip-version-check -i https://pypi.tuna.tsinghua.edu.cn/simple -r "$SERVER_DIR/requirements.txt" </dev/null \
      || die "pip install failed"
  fi
fi

# ---------------------------------------------------------------------------
# detect public IP (for the default endpoint when no --domain/--endpoint given)
# ---------------------------------------------------------------------------
detect_public_ip() {
  local ip=""
  if have curl; then
    ip="$(curl -4 -fsS --max-time 4 https://api.ipify.org 2>/dev/null || true)"
    [ -n "$ip" ] || ip="$(curl -4 -fsS --max-time 4 https://4.ipw.cn 2>/dev/null || true)"
    [ -n "$ip" ] || ip="$(curl -4 -fsS --max-time 4 https://ip.3322.net 2>/dev/null | tr -d '[:space:]' || true)"
  fi
  if [ -z "$ip" ]; then
    ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}')"
  fi
  printf '%s' "$ip"
}
PUBLIC_IP="$(detect_public_ip)"

# ---------------------------------------------------------------------------
# write .env (preserves existing secrets/data settings; updates gateway fields)
# ---------------------------------------------------------------------------
DB_EXISTED=0
if [ -f "$DATA_DIR/vpn.db" ]; then DB_EXISTED=1; fi

log "Writing ${ENV_FILE}"
AY_ENV_FILE="$ENV_FILE" AY_DATA_DIR="$DATA_DIR" AY_DOMAIN="$DOMAIN" AY_WG_PORT="$WG_PORT" \
AY_SUBNET="$SUBNET" AY_GW_IP="$GW_IP" AY_PUBKEY="$SERVER_PUBKEY" AY_ENDPOINT="$ENDPOINT" \
AY_PUBLIC_IP="$PUBLIC_IP" AY_ALLOWED="$ALLOWED_IPS" AY_ADMIN_EMAIL="$ADMIN_EMAIL" \
AY_ADMIN_PASSWORD="$ADMIN_PASSWORD" AY_DB_EXISTED="$DB_EXISTED" \
python3 - <<'PY' > /tmp/intravpn-env-summary
import os, shlex, secrets, string

env_file = os.environ["AY_ENV_FILE"]
existing = {}
if os.path.exists(env_file):
    for line in open(env_file, encoding="utf-8", errors="replace"):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        existing[k.strip()] = v.strip()

managed = {}
# preserved/secret values
jwt = existing.get("VPN_JWT_SECRET") or secrets.token_urlsafe(48)
admin_email_arg = os.environ.get("AY_ADMIN_EMAIL", "").strip()
admin_email = admin_email_arg or existing.get("VPN_ADMIN_EMAIL") or "admin@example.com"
pw_arg = os.environ.get("AY_ADMIN_PASSWORD", "")
pw_existing = existing.get("VPN_ADMIN_PASSWORD", "")
show_password = False
if pw_arg:
    admin_password = pw_arg
    show_password = True
elif pw_existing:
    admin_password = pw_existing
else:
    alphabet = string.ascii_letters + string.digits
    admin_password = "".join(secrets.choice(alphabet) for _ in range(16))
    show_password = True

domain = os.environ.get("AY_DOMAIN", "").strip()
wg_port = os.environ.get("AY_WG_PORT", "51820")
endpoint_arg = os.environ.get("AY_ENDPOINT", "").strip()
if endpoint_arg:
    endpoint = endpoint_arg
elif domain:
    endpoint = f"{domain}:{wg_port}"
elif existing.get("VPN_WG_ENDPOINT"):
    endpoint = existing["VPN_WG_ENDPOINT"]
else:
    endpoint = f'{os.environ.get("AY_PUBLIC_IP") or "127.0.0.1"}:{wg_port}'

allowed_arg = os.environ.get("AY_ALLOWED", "").strip()
allowed = allowed_arg or existing.get("VPN_WG_ALLOWED_IPS", "")

managed.update({
    "VPN_APP_NAME": existing.get("VPN_APP_NAME", "IntraVPN"),
    "VPN_DATA_DIR": os.environ["AY_DATA_DIR"],
    "VPN_DB_PATH": os.path.join(os.environ["AY_DATA_DIR"], "vpn.db"),
    "VPN_JWT_SECRET": jwt,
    "VPN_TOKEN_TTL_HOURS": existing.get("VPN_TOKEN_TTL_HOURS", "168"),
    "VPN_ADMIN_EMAIL": admin_email,
    "VPN_ADMIN_PASSWORD": admin_password,
    "VPN_WG_DRIVER": "linux",
    "VPN_WG_INTERFACE": existing.get("VPN_WG_INTERFACE", "wg0"),
    "VPN_WG_SUBNET": os.environ["AY_SUBNET"],
    "VPN_WG_ENDPOINT": endpoint,
    "VPN_WG_LISTEN_PORT": wg_port,
    "VPN_WG_SERVER_PUBLIC_KEY": os.environ["AY_PUBKEY"],
    "VPN_DNS": os.environ["AY_GW_IP"],
    "VPN_WG_ALLOWED_IPS": allowed,
})
for k in ("VPN_MAX_DEVICES", "VPN_REQUIRE_INVITE", "VPN_ALLOW_REGISTRATION", "VPN_ONLINE_WINDOW"):
    if k in existing:
        managed[k] = existing[k]
for k, v in existing.items():
    if k not in managed:
        managed[k] = v

with open(env_file, "w", encoding="utf-8") as f:
    f.write("# Managed by IntraVPN server/install.sh (systemd EnvironmentFile)\n")
    for k, v in managed.items():
        f.write(f"{k}={v}\n")
os.chmod(env_file, 0o600)

print("ADMIN_EMAIL_Q=" + shlex.quote(admin_email))
print("ADMIN_PASSWORD_Q=" + shlex.quote(admin_password))
print("SHOW_PASSWORD=" + ("1" if show_password else "0"))
print("ENDPOINT_Q=" + shlex.quote(endpoint))
PY
# shellcheck disable=SC1091
. /tmp/intravpn-env-summary
rm -f /tmp/intravpn-env-summary

# ---------------------------------------------------------------------------
# systemd service
# ---------------------------------------------------------------------------
if [ "$NO_NGINX" = 1 ]; then
  BACKEND_HOST="0.0.0.0"; BACKEND_PORT="$PANEL_PORT"
else
  BACKEND_HOST="127.0.0.1"; BACKEND_PORT="$INTERNAL_PORT"
fi

log "Installing systemd unit /etc/systemd/system/${SERVICE_NAME}.service"
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
# Managed by IntraVPN server/install.sh
[Unit]
Description=IntraVPN backend (FastAPI + admin console)
After=network-online.target wg-quick@${WG_IFACE}.service
Wants=network-online.target wg-quick@${WG_IFACE}.service

[Service]
Type=simple
WorkingDirectory=${SERVER_DIR}
EnvironmentFile=${ENV_FILE}
ExecStart=${VENV_DIR}/bin/python -m uvicorn app.main:app --host ${BACKEND_HOST} --port ${BACKEND_PORT}
Restart=always
RestartSec=3
User=root

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "$SERVICE_NAME" >/dev/null 2>&1 || true
systemctl restart "$SERVICE_NAME" || die "failed to start ${SERVICE_NAME} (see: journalctl -u ${SERVICE_NAME} -n 50)"

# ---------------------------------------------------------------------------
# nginx
# ---------------------------------------------------------------------------
NGINX_MODE="none"
if [ "$NO_NGINX" = 0 ]; then
  NGINX_DIR_AVAIL="/etc/nginx/sites-available"
  NGINX_DIR_ENABLED="/etc/nginx/sites-enabled"
  if [ ! -d "$NGINX_DIR_AVAIL" ]; then
    NGINX_DIR_AVAIL="/etc/nginx/conf.d"
    NGINX_DIR_ENABLED=""
  fi
  NGINX_SITE_PATH="$NGINX_DIR_AVAIL/$NGINX_SITE"

  PROXY_BLOCK="    location / {
        proxy_pass http://127.0.0.1:${INTERNAL_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
    }"

  if [ -n "$DOMAIN" ]; then
    # ---- resolve certificate ----
    CERT="$TLS_CERT"; KEY="$TLS_KEY"
    if [ -z "$CERT" ] && [ -f "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" ]; then
      CERT="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"
      KEY="/etc/letsencrypt/live/${DOMAIN}/privkey.pem"
    fi
    if [ -z "$CERT" ]; then
      [ -n "$ACME_EMAIL" ] || die "No certificate found for ${DOMAIN}. Provide --tls-cert/--tls-key, pre-issue /etc/letsencrypt/live/${DOMAIN}/, or pass --acme-email to issue one."
      log "Issuing Let's Encrypt certificate for ${DOMAIN} via certbot --nginx"
      mkdir -p "$NGINX_DIR_AVAIL"
      cat > "$NGINX_SITE_PATH" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};
    ${PROXY_BLOCK}
}
EOF
      [ -n "$NGINX_DIR_ENABLED" ] && ln -sf "$NGINX_SITE_PATH" "$NGINX_DIR_ENABLED/$NGINX_SITE"
      nginx -t >/dev/null 2>&1 && systemctl reload nginx >/dev/null 2>&1 || die "nginx config test failed"
      certbot certonly --nginx --non-interactive --agree-tos -m "$ACME_EMAIL" -d "$DOMAIN" \
        || die "certbot failed (port 80 must be reachable from the internet; alternatively use --tls-cert/--tls-key with a DNS-01 cert)"
      CERT="/etc/letsencrypt/live/${DOMAIN}/fullchain.pem"
      KEY="/etc/letsencrypt/live/${DOMAIN}/privkey.pem"
    fi
    [ -f "$CERT" ] || die "certificate not found: $CERT"
    [ -f "$KEY" ] || die "certificate key not found: $KEY"
    if [ "$HTTPS_PORT" = 443 ] || [ "$HTTP_PORT" = 80 ] || [ "$HTTP_PORT" = 443 ]; then
      rm -f /etc/nginx/sites-enabled/default
    fi
    SUFFIX=""
    [ "$HTTPS_PORT" = 443 ] || SUFFIX=":${HTTPS_PORT}"
    {
      if [ "$HTTP_PORT" != 0 ]; then
        echo "server {"
        echo "    listen ${HTTP_PORT};"
        echo "    listen [::]:${HTTP_PORT};"
        echo "    server_name ${DOMAIN};"
        echo "    return 301 https://\$host${SUFFIX}\$request_uri;"
        echo "}"
        echo
      fi
      echo "server {"
      echo "    listen ${HTTPS_PORT} ssl http2;"
      echo "    listen [::]:${HTTPS_PORT} ssl http2;"
      echo "    server_name ${DOMAIN};"
      echo "    ssl_certificate     ${CERT};"
      echo "    ssl_certificate_key ${KEY};"
      echo "    ssl_protocols TLSv1.2 TLSv1.3;"
      echo "    ssl_prefer_server_ciphers off;"
      echo "    ssl_session_cache shared:INTRAVPN_TLS:10m;"
      echo "    client_max_body_size 8m;"
      echo "    server_tokens off;"
      echo "    add_header X-Content-Type-Options nosniff always;"
      echo "    add_header X-Frame-Options SAMEORIGIN always;"
      echo "    add_header Referrer-Policy no-referrer always;"
      echo ""
      echo "$PROXY_BLOCK"
      echo "}"
    } > "$NGINX_SITE_PATH"
    NGINX_MODE="https"
  else
    if [ "$PANEL_PORT" = 80 ] || [ "$PANEL_PORT" = 443 ]; then rm -f /etc/nginx/sites-enabled/default; fi
    cat > "$NGINX_SITE_PATH" <<EOF
server {
    listen ${PANEL_PORT};
    listen [::]:${PANEL_PORT};
    server_name _;
    client_max_body_size 8m;
    server_tokens off;
${PROXY_BLOCK}
}
EOF
    NGINX_MODE="http"
  fi

  if [ -n "$NGINX_DIR_ENABLED" ]; then
    ln -sf "$NGINX_SITE_PATH" "$NGINX_DIR_ENABLED/$NGINX_SITE"
  fi
  nginx -t || die "nginx configuration test failed"
  systemctl enable nginx >/dev/null 2>&1 || true
  systemctl reload nginx 2>/dev/null || systemctl restart nginx || die "failed to reload nginx"
fi

# ---------------------------------------------------------------------------
# firewall (ufw only if already active)
# ---------------------------------------------------------------------------
if have ufw && ufw status 2>/dev/null | grep -q "Status: active"; then
  log "Opening firewall (ufw): ${WG_PORT}/udp + panel TCP port"
  ufw allow "${WG_PORT}/udp" >/dev/null 2>&1 || warn "ufw allow ${WG_PORT}/udp failed"
  if [ "$NO_NGINX" = 1 ] || [ -z "$DOMAIN" ]; then
    ufw allow "${PANEL_PORT}/tcp" >/dev/null 2>&1 || warn "ufw allow ${PANEL_PORT}/tcp failed"
  else
    ufw allow "${HTTPS_PORT}/tcp" >/dev/null 2>&1 || warn "ufw allow ${HTTPS_PORT}/tcp failed"
  fi
else
  warn "ufw is not active — make sure your cloud security group / firewall allows ${WG_PORT}/udp and the panel port."
fi

# ---------------------------------------------------------------------------
# health check
# ---------------------------------------------------------------------------
log "Waiting for the backend to become ready ..."
HEALTH_URL="http://127.0.0.1:${BACKEND_PORT}/api/v1/health"
READY=0
for _ in $(seq 1 25); do
  if have curl && curl -fsS --max-time 2 "$HEALTH_URL" >/dev/null 2>&1; then READY=1; break; fi
  sleep 1
done
HEALTH_TEXT=""
if have curl; then HEALTH_TEXT="$(curl -fsS --max-time 3 "$HEALTH_URL" 2>/dev/null || true)"; fi
if [ "$READY" != 1 ]; then
  warn "backend did not answer on $HEALTH_URL — check: journalctl -u ${SERVICE_NAME} -n 50"
elif ! printf '%s' "$HEALTH_TEXT" | grep -q '"driver":"linux"'; then
  warn "backend is up but gateway driver is not 'linux': $HEALTH_TEXT"
fi

# ---------------------------------------------------------------------------
# summary
# ---------------------------------------------------------------------------
if [ "$NO_NGINX" = 1 ] || [ -z "$DOMAIN" ]; then
  SHOW_HOST="${PUBLIC_IP:-<server-ip>}"
  PANEL_URL="http://${SHOW_HOST}:${PANEL_PORT}/"
else
  SUFFIX=""
  [ "$HTTPS_PORT" = 443 ] || SUFFIX=":${HTTPS_PORT}"
  PANEL_URL="https://${DOMAIN}${SUFFIX}/"
fi

echo
echo "============================================================"
echo " IntraVPN self-hosted server is ready"
echo "============================================================"
echo " Admin console : ${PANEL_URL}admin/"
echo " API base URL  : ${PANEL_URL}"
echo " Client server : ${PANEL_URL%/}   (desktop/Android login: server address)"
echo " Admin email   : ${ADMIN_EMAIL_Q}"
if [ "$SHOW_PASSWORD" = 1 ]; then
  if [ "$DB_EXISTED" = 1 ]; then
    echo " Admin password: ${ADMIN_PASSWORD_Q}  (database already existed — only used on first init)"
  else
    echo " Admin password: ${ADMIN_PASSWORD_Q}  (shown once — save it now)"
  fi
else
  echo " Admin password: (unchanged — existing config)"
fi
echo " WG endpoint   : ${ENDPOINT_Q}"
echo " WG public key : ${SERVER_PUBKEY}"
echo " WG interface  : ${WG_IFACE} (${GW_IP}/24, udp/${WG_PORT}, NAT via ${EGRESS_IFACE})"
echo " Server public : ${PUBLIC_IP:-unknown}"
echo " Program dir   : ${SERVER_DIR}  (env: ${ENV_FILE})"
echo " Data dir      : ${DATA_DIR}"
echo " Service       : systemctl status ${SERVICE_NAME}   logs: journalctl -u ${SERVICE_NAME} -f"
echo " WireGuard     : wg show ${WG_IFACE}   systemctl status wg-quick@${WG_IFACE}"
echo
echo " Notes:"
echo "  - Open UDP ${WG_PORT} (and TCP port for the admin console) in your cloud"
echo "    security group / firewall if applicable."
echo "  - Clients use the 'Client server' URL above as the server address;"
echo "    device connection params are pushed from the admin console."
echo "  - Upgrade: re-run this script (keeps .env, data and keys)."
echo "  - Uninstall: sudo bash $0 --uninstall [--purge]"
echo
