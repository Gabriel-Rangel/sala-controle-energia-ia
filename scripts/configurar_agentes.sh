#!/usr/bin/env bash
# Preenche agentes/agent.toml (a partir de agent.toml.example) com o seu catálogo/schema antes do `agentbricks deploy`.
# O agent.toml é versionado com marcadores {CATALOGO}.{SCHEMA} porque o deploy só envia arquivos rastreados pelo git.
# Uso: ./scripts/configurar_agentes.sh <catalogo> <schema> [perfil]
set -euo pipefail
[ $# -ge 2 ] || { echo "uso: $0 <catalogo> <schema> [perfil]"; exit 1; }
cd "$(dirname "$0")/../agentes"
sed -e "s/{CATALOGO}/$1/g" -e "s/{SCHEMA}/$2/g" -e '/^# Modelo:/d' agent.toml.example > agent.toml
if [ -n "${3:-}" ]; then printf 'DATABRICKS_CONFIG_PROFILE=%s\n' "$3" > .env; fi
echo "agent.toml gerado para $1.$2:"; grep -o 'function = "[^"]*"' agent.toml
