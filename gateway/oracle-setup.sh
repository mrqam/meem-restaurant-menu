#!/usr/bin/env bash
set -euo pipefail

# One-command setup for MEEM WhatsApp QR Gateway on Oracle Cloud Always Free (Ubuntu)
APP_DIR="/opt/meem-gateway"
SITE_URL="https://patient-yarrow-fby7.here.now"
PORT="8787"

echo "=== 1) Installing Node.js 20 & Caddy (auto HTTPS) ==="
sudo apt-get update -y
sudo apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "=== 2) Installing gateway dependencies ==="
sudo mkdir -p "$APP_DIR/data"
sudo cp -r ./* "$APP_DIR/"
cd "$APP_DIR"
sudo npm install --omit=dev

TOKEN=$(openssl rand -hex 24)
PUBLIC_IP=$(curl -s https://api.ipify.org || hostname -I | awk '{print $1}')
HOST_DOMAIN="${PUBLIC_IP//./-}.sslip.io"

echo "=== 3) Creating systemd service (24/7 auto-restart) ==="
sudo tee /etc/systemd/system/meem-gateway.service >/dev/null <<EOF
[Unit]
Description=MEEM WhatsApp Gateway
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR
Environment=DATA_DIR=$APP_DIR/data
Environment=SITE_URL=$SITE_URL
Environment=HOST=127.0.0.1
Environment=PORT=$PORT
Environment=GATEWAY_TOKEN=$TOKEN
Environment=POLL_MINUTES=5
Environment=SCHEDULER=1
ExecStart=/usr/bin/node server.mjs
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now meem-gateway

echo "=== 4) Installing Caddy for free automatic HTTPS ==="
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
sudo apt-get update -y && sudo apt-get install -y caddy

sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
$HOST_DOMAIN {
  reverse_proxy 127.0.0.1:$PORT
}
EOF

sudo systemctl restart caddy

echo ""
echo "======================================================"
echo " MEEM WhatsApp Gateway is running 24/7!"
echo " Gateway URL : https://$HOST_DOMAIN"
echo " Password    : $TOKEN"
echo "======================================================"
echo "Paste these two values in: /admin/ -> الواتساب -> الربط"
