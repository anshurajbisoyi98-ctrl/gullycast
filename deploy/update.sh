#!/usr/bin/env bash
# Builds what is checked out and replaces the two servers one at a time, so the match never stops.
set -euo pipefail
cd "$(dirname "$0")"
docker compose build app1
docker compose up -d --wait app1
docker compose up -d --wait app2
docker compose up -d --wait
docker image prune -f >/dev/null
