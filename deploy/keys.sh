#!/usr/bin/env bash
# Asks for the secrets and keeps them in deploy/.env on this machine. Nothing typed is shown. Enter keeps the current value.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
for name in GROQ_API_KEY GEMINI_API_KEY ADMIN_EMAIL ADMIN_PASSWORD; do
  while true; do
    read -rsp "$name: " value; echo
    case $value in
      '') break ;;
      *"'"* | *'\'*) echo "  Please choose one without ' or \\" ;;
      *) if [ "$name" = ADMIN_PASSWORD ] && [ ${#value} -lt 12 ]; then echo '  At least 12 characters, please'; continue; fi
         { grep -v "^$name=" .env || true; printf "%s='%s'\n" "$name" "$value"; } > .env.new && mv .env.new .env
         echo "  saved (${#value} characters)"; break ;;
    esac
  done
done
docker compose up -d --wait app1
docker compose up -d --wait app2
echo 'Done. The site is running with the new values.'
