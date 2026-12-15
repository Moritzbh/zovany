#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
docker compose version >/dev/null || { echo "Install Docker with Compose v2 or open docs/index.html."; exit 1; }
docker info >/dev/null || { echo "Start Docker and retry."; exit 1; }
if [ ! -f .env.demo ]; then
  command -v openssl >/dev/null || { echo "OpenSSL is required."; exit 1; }
  for name in DB_KEY SESSION_KEY TOKEN_KEY; do
    key=$(openssl rand -hex 32)
    printf '%s=%s\n' "$name" "$key"
  done > .env.demo.tmp
  mv .env.demo.tmp .env.demo
fi
compose_local(){ docker compose --env-file .env.demo "$@"; }
case "${1:-start}" in
  stop) compose_local stop ;;
  logs) compose_local logs --tail 60 ;;
  test) compose_local exec -T app node scripts/smoke-local.mjs ;;
  start)
    compose_local up --build -d --wait
    if [ "${CI:-}" = "true" ]; then exit 0; fi
    printf '\nOpen http://127.0.0.1:3194/login\nEmail demo@example.test\nPassword '
    compose_local exec -T app cat /state/login
    printf '\n'
    ;;
  *) echo "Use start, stop, logs or test"; exit 1 ;;
esac
