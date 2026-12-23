#!/bin/sh
# Run after npm run up. Both the pull request and the release use it, so what ships has passed the same checks.
set -eu
curl -fsS http://127.0.0.1:8787/readyz
curl -fsS http://127.0.0.1:8787/ | grep -q app.js
uid=$(docker compose exec -T api id -u); echo "runs as $uid"; [ "$uid" -gt 0 ]
if docker compose exec -T api sh -c 'echo x > /tmp/x'; then echo "It can write to its disk"; exit 1; fi
if docker compose exec -T api printenv FRD_ADMIN_DATABASE_URL; then echo "It holds the owner's login"; exit 1; fi
docker compose logs api --no-log-prefix | node -e "require('node:fs').readFileSync(0, 'utf8').trim().split('\n').forEach((l) => JSON.parse(l))"
