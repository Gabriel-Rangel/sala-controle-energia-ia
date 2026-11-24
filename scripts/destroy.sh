#!/usr/bin/env bash
# Remove os recursos do bundle e os schemas criados pelo job de setup.
# Uso: ./scripts/destroy.sh [-t <target>]
set -euo pipefail
cd "$(dirname "$0")/.."
VARS=$(databricks bundle validate "$@" -o json | python3 -c "import json,sys;v=json.load(sys.stdin)['variables'];print(v['catalog']['value'],v['schema']['value'],v['warehouse_id']['value'])")
read -r CAT SCH WH <<<"$VARS"
read -r -p "Apagar o app, o pipeline, o projeto Lakebase, o job e os schemas ${CAT}.${SCH} e ${CAT}.${SCH}_raw? [s/N] " ok
[ "$ok" = "s" ] || exit 0
databricks bundle destroy --auto-approve "$@"
for s in "${SCH}" "${SCH}_raw"; do
  databricks api post /api/2.0/sql/statements "$@" --json "{\"warehouse_id\":\"${WH}\",\"statement\":\"DROP SCHEMA IF EXISTS \`${CAT}\`.\`${s}\` CASCADE\",\"wait_timeout\":\"50s\"}" >/dev/null && echo "schema ${CAT}.${s} removido"
done
echo "O espaço Genie criado pelo setup deve ser apagado pela interface (Genie > espaço > Excluir)."
