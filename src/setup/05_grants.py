# -*- coding: utf-8 -*-
"""Permissões de Unity Catalog para o service principal do app.
Leitura em tudo; escrita só onde o app grava: ordem_servico (OS aprovada pelos agentes) e scada_leituras (Zerobus)."""
import os, sys
from _comum import args, spark

A = args("app_sp")
if not A.app_sp:
    raise SystemExit("--app_sp (client id do service principal do app) é obrigatório")
s, sp = spark(), f"`{A.app_sp}`"
cat, sch, raw = f"`{A.catalog}`", f"`{A.catalog}`.`{A.schema}`", f"`{A.catalog}`.`{A.raw}`"
for q in [f"GRANT USE CATALOG ON CATALOG {cat} TO {sp}",
          f"GRANT USE SCHEMA, SELECT ON SCHEMA {sch} TO {sp}",
          f"GRANT MODIFY ON TABLE {sch}.ordem_servico TO {sp}",
          f"GRANT USE SCHEMA, SELECT ON SCHEMA {raw} TO {sp}",
          f"GRANT MODIFY ON TABLE {raw}.scada_leituras TO {sp}"]:
    s.sql(q); print(q)
