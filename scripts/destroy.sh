#!/usr/bin/env bash
# Remove os recursos do bundle e os schemas criados pelo job de setup.
# Uso: ./scripts/destroy.sh [-t <target>]
set -euo pipefail
cd "$(dirname "$0")/.."
VARS=$(databricks bundle validate "$@" -o json | python3 -c "import json,sys;d=json.load(sys.stdin);v=d['variables'];print(v['catalog']['value'],v['schema']['value'],v['warehouse_id']['value'],d['workspace'].get('profile') or '-',d['workspace'].get('host') or '-')")
read -r CAT SCH WH PERFIL HOST <<<"$VARS"
TITULO=$(databricks bundle validate "$@" -o json | python3 -c "import json,sys;print(json.load(sys.stdin)['variables']['genie_space_title']['value'])")
# perfil para as chamadas diretas de API: DATABRICKS_CONFIG_PROFILE, o do target, ou o único perfil com esse host
if [ -z "${DATABRICKS_CONFIG_PROFILE:-}" ] && [ "$PERFIL" = "-" ] && [ "$HOST" != "-" ]; then
  PERFIL=$(databricks auth profiles -o json 2>/dev/null | python3 -c "
import json, sys
alvo = sys.argv[1].rstrip('/')
m = [p['name'] for p in json.load(sys.stdin).get('profiles', []) if (p.get('host') or '').rstrip('/') == alvo]
print(m[0] if len(m) == 1 else '-')" "$HOST")
  [ "$PERFIL" = "-" ] && { echo "Defina DATABRICKS_CONFIG_PROFILE com o perfil do workspace $HOST e rode de novo."; exit 1; }
fi
PP=(); [ "$PERFIL" != "-" ] && PP=(--profile "$PERFIL")
read -r -p "Apagar o app, o pipeline, o projeto Lakebase, o job, o espaço Genie \"${TITULO}\" e os schemas ${CAT}.${SCH} e ${CAT}.${SCH}_raw? [s/N] " ok
[ "$ok" = "s" ] || exit 0
databricks bundle destroy --auto-approve "$@"
for s in "${SCH}" "${SCH}_raw"; do
  ST=$(databricks api post /api/2.0/sql/statements ${PP[@]+"${PP[@]}"} --json "{\"warehouse_id\":\"${WH}\",\"statement\":\"DROP SCHEMA IF EXISTS \`${CAT}\`.\`${s}\` CASCADE\",\"wait_timeout\":\"50s\"}" | python3 -c "import json,sys;print(json.load(sys.stdin)['status']['state'])")
  echo "schema ${CAT}.${s}: ${ST}"
done
for ID in $(databricks api get /api/2.0/genie/spaces ${PP[@]+"${PP[@]}"} | python3 -c "
import json, sys
print(' '.join(s['space_id'] for s in json.load(sys.stdin).get('spaces', []) if (s.get('title') or '').strip() == sys.argv[1]))" "$TITULO"); do
  databricks api delete "/api/2.0/genie/spaces/$ID" ${PP[@]+"${PP[@]}"} >/dev/null && echo "espaço Genie $ID removido"
done
