#!/usr/bin/env bash
# Deploy completo: bundle (app, pipeline, Lakebase, job) + job de setup (dados de exemplo, Genie, permissões).
# Uso: ./scripts/deploy.sh [-t <target>]   (padrão: target default do target.yml)
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f target.yml ] || { echo "Crie o target.yml a partir de target.yml.example"; exit 1; }
databricks bundle validate "$@" >/dev/null
echo "▶ deploy do bundle"; databricks bundle deploy "$@"
echo "▶ publica o código do app"; databricks bundle run sala_controle "$@"
echo "▶ job de setup (dados de exemplo, pipeline, Genie, permissões)"; databricks bundle run setup "$@"
APP=$(databricks bundle summary "$@" -o json | python3 -c "import json,sys;print(json.load(sys.stdin)['resources']['apps']['sala_controle']['name'])")
URL=$(databricks apps get "$APP" "$@" -o json 2>/dev/null | python3 -c "import json,sys;print(json.load(sys.stdin).get('url',''))" || true)
echo "✔ pronto. App: ${URL}"
