#!/bin/sh
# Startet das gebaute Paket so, wie es im Container läuft, mit frischer Datenbank.
set -e
rm -rf data/e2e
mkdir -p data/e2e
[ -n "$SKIP_BUILD" ] || npx next build >data/e2e/build.log 2>&1 || { cat data/e2e/build.log; exit 1; }
rm -rf .next/standalone/public .next/standalone/.next/static
cp -R public .next/standalone/public
cp -R .next/static .next/standalone/.next/static
npx prisma migrate deploy >/dev/null
exec node .next/standalone/server.js
