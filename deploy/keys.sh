#!/usr/bin/env bash
# Asks for the secrets and keeps them in deploy/.env on this machine. Keys and passwords are not shown. Enter keeps the current value.
# keys.sh asks for all four. keys.sh ADMIN_EMAIL ADMIN_PASSWORD asks for just those.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
[ $# -gt 0 ] || set -- GROQ_API_KEY GEMINI_API_KEY ADMIN_EMAIL ADMIN_PASSWORD
for name in "$@"; do
  while true; do
    if [ "$name" = ADMIN_EMAIL ]; then read -rp "$name: " value; else read -rsp "$name: " value; echo; fi
    case $value in
      '') break ;;
      *"'"* | *'\'*) echo "  Please choose one without ' or \\" ;;
      *) if [ "$name" = ADMIN_PASSWORD ] && [ ${#value} -lt 12 ]; then echo '  At least 12 characters, please'; continue; fi
         if [ "$name" = ADMIN_EMAIL ] && [[ ! $value =~ ^[^@\ ]+@[^@\ ]+\.[^@\ ]+$ ]]; then echo '  A full email address, please, such as admin@example.com'; continue; fi
         { grep -v "^$name=" .env || true; printf "%s='%s'\n" "$name" "$value"; } > .env.new && mv .env.new .env
         echo "  saved (${#value} characters)"; break ;;
    esac
  done
done
docker compose up -d --wait app1
docker compose up -d --wait app2
echo 'Done. The site is running with the new values.'
