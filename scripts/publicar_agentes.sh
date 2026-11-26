#!/usr/bin/env bash
# Publica os agentes (agentes/) no Agent Runtime e autoriza o app da Sala de Controle a chamá-los.
# Pré-requisito: ./scripts/configurar_agentes.sh <catalogo> <schema> e o job de setup já executado.
# Uso: ./scripts/publicar_agentes.sh [-t <target>]    (perfil: o mesmo do bundle)
set -euo pipefail
cd "$(dirname "$0")/.."
grep -q "{CATALOGO}" agentes/agent.toml && { echo "Rode antes: ./scripts/configurar_agentes.sh <catalogo> <schema>"; exit 1; }
PERFIL=$(databricks bundle validate "$@" -o json | python3 -c "import json,sys;print(json.load(sys.stdin)['workspace'].get('profile') or '')")
APP=$(databricks bundle summary "$@" -o json | python3 -c "import json,sys;print(json.load(sys.stdin)['resources']['apps']['sala_controle']['name'])")
P=${PERFIL:+-p $PERFIL}; PP=${PERFIL:+--profile $PERFIL}
echo "▶ deploy do agente (Agent Runtime)"; (cd agentes && AGENTBRICKS_DISABLE_AGENT_HINT=1 agentbricks $P deploy)
AG=$(cd agentes && python3 -c "import tomllib;print('agent-bricks-'+tomllib.load(open('agent.toml','rb'))['agent']['deployment_name'])")
SP=$(databricks apps get "$APP" $PP -o json | python3 -c "import json,sys;print(json.load(sys.stdin)['service_principal_client_id'])")
databricks api patch "/api/2.0/permissions/apps/$AG" $PP --json "{\"access_control_list\":[{\"service_principal_name\":\"$SP\",\"permission_level\":\"CAN_USE\"}]}" >/dev/null
URL=$(databricks apps get "$AG" $PP -o json | python3 -c "import json,sys;print(json.load(sys.stdin)['url'])")
echo "✔ $AG publicado; o app $APP pode chamá-lo."
echo "  Agora defina no target.yml:   agent_url: $URL"
echo "  e rode ./scripts/deploy.sh"
