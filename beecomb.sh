#!/bin/sh
# Abre Beecomb Agents en el navegador. Ejecútalo desde la carpeta del proyecto que quieras observar.
# Aviso: al iniciar añade sus hooks a ~/.claude/settings.json si no están.
DIR="$(cd "$(dirname "$0")" && pwd)"
APP="$DIR/app/dist/app.js"
[ -f "$APP" ] || { echo "Falta compilar: pnpm install && pnpm run build:app" >&2; exit 1; }
exec node "$APP" "$@"
