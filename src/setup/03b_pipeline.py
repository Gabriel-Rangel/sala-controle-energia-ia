# -*- coding: utf-8 -*-
"""Garante que o pipeline de telemetria rodou pelo menos uma vez (cria leitura_live e tag_estado, usadas pelo Genie).
Se o pipeline for contínuo e já estiver rodando, só espera a tabela tag_estado existir."""
import os, sys, time
from _comum import args
from databricks.sdk import WorkspaceClient

A = args("pipeline_id")
w = WorkspaceClient()
p = w.pipelines.get(A.pipeline_id)
alvo = f"{A.catalog}.{A.schema}.tag_estado"
continuo = bool(p.spec and p.spec.continuous)
if continuo and p.state and p.state.value == "RUNNING":
    print("pipeline contínuo já em execução")
else:
    up = w.pipelines.start_update(A.pipeline_id).update_id
    print("update iniciado:", up)
    while True:
        st = w.pipelines.get_update(A.pipeline_id, up).update.state.value
        if st in ("COMPLETED", "FAILED", "CANCELED"):
            break
        if continuo and st == "RUNNING" and w.tables.exists(alvo).table_exists:
            break
        time.sleep(15)
    if st in ("FAILED", "CANCELED"):
        raise SystemExit(f"pipeline terminou em {st}")
for _ in range(80):
    if w.tables.exists(alvo).table_exists:
        print("ok", alvo); break
    time.sleep(15)
else:
    raise SystemExit(f"{alvo} não apareceu")
