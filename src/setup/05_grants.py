# -*- coding: utf-8 -*-
"""Permissões de Unity Catalog (e do pipeline) para o service principal do app.
Leitura em tudo; escrita só onde o app grava: ordem_servico (OS aprovada pelos agentes) e scada_leituras (Zerobus)."""
import os, sys
from _comum import args, spark

A = args("app_sp", "pipeline_id")
if not A.app_sp:
    raise SystemExit("--app_sp (client id do service principal do app) é obrigatório")
s, sp = spark(), f"`{A.app_sp}`"
cat, sch, raw = f"`{A.catalog}`", f"`{A.catalog}`.`{A.schema}`", f"`{A.catalog}`.`{A.raw}`"
for q in [f"GRANT USE CATALOG ON CATALOG {cat} TO {sp}",
          f"GRANT USE SCHEMA, SELECT, EXECUTE ON SCHEMA {sch} TO {sp}",   # EXECUTE: funções usadas pelos agentes
          f"GRANT MODIFY ON TABLE {sch}.ordem_servico TO {sp}",
          f"GRANT USE SCHEMA, SELECT ON SCHEMA {raw} TO {sp}",
          f"GRANT MODIFY ON TABLE {raw}.scada_leituras TO {sp}"]:
    s.sql(q); print(q)

if A.pipeline_id:   # o app dispara atualizações do pipeline durante a demonstração (app/backend/atualizador.py)
    from databricks.sdk import WorkspaceClient
    WorkspaceClient().api_client.do("PATCH", f"/api/2.0/permissions/pipelines/{A.pipeline_id}",
                                    body={"access_control_list": [{"service_principal_name": A.app_sp, "permission_level": "CAN_RUN"}]})
    print("CAN_RUN no pipeline", A.pipeline_id)
