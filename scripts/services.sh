#!/bin/sh
# Private Postgres (5544) and Redis (6399) for development. Data lives in .local/.
cd "$(dirname "$0")/.." && mkdir -p .local && export LC_ALL=en_US.UTF-8
case "$1" in
  stop) pg_ctl -D .local/pg -w stop; redis-cli -p 6399 shutdown nosave ;;
  *)
    [ -d .local/pg ] || initdb -D .local/pg -U gully --auth=trust >/dev/null
    pg_ctl -D .local/pg status >/dev/null || pg_ctl -D .local/pg -o "-p 5544 -c listen_addresses=127.0.0.1 -k /tmp" -l .local/pg.log -w start >/dev/null
    for db in gully gully_test; do createdb -h 127.0.0.1 -p 5544 -U gully $db 2>/dev/null; done
    redis-cli -p 6399 ping >/dev/null 2>&1 || redis-server --port 6399 --save '' --daemonize yes --dir "$PWD/.local" >/dev/null
    echo "postgres://gully@127.0.0.1:5544/gully  redis://127.0.0.1:6399" ;;
esac
