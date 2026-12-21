#!/usr/bin/env bash
# Run once on a new Ubuntu machine. Usage: setup.sh <site address>
set -euo pipefail
site=$1
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-compose-v2 docker-buildx git >/dev/null
sudo usermod -aG docker "$USER"
if [ ! -f /swapfile ]; then # building the site needs more memory than running it
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
[ -d ~/gullycast ] || git clone -q https://github.com/anshurajbisoyi98-ctrl/gullycast.git ~/gullycast
cd ~/gullycast/deploy
if [ ! -f .env ]; then
  (umask 077; printf 'SITE=%s\nPOSTGRES_PASSWORD=%s\nJWT_SECRET=%s\n' "$site" "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > .env)
fi
sudo ./update.sh
