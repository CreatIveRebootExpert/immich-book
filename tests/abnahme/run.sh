#!/bin/sh
# M7: kompletter Ablauf im Container, mit eigenem Projektnamen, Wegwerfschlüssel und nachgestellten Diensten.
set -e
cd "$(dirname "$0")/../.."
ENVFILE=$(mktemp)
cat > "$ENVFILE" <<X
APP_PORT=3102
APP_URL=http://localhost:3102
IMMICH_URL=http://host.docker.internal:3196
ENCRYPTION_KEY=$(openssl rand -base64 32)
ANTHROPIC_API_KEY=test
X
C="docker compose -p immich-book-check --env-file $ENVFILE -f docker-compose.yml -f tests/abnahme/compose.yml"
trap '$C logs --no-log-prefix app > data/abnahme.log 2>&1 || true; $C down -v >/dev/null 2>&1; rm -f "$ENVFILE"' EXIT
$C up -d --build --wait --quiet-pull >/dev/null
RESTART="$C restart app" npx playwright test -c tests/abnahme/playwright.config.ts
