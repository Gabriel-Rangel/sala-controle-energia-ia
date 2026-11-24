# -*- coding: utf-8 -*-
"""Metadados (pequenos e quase estáticos) lidos do Unity Catalog e mantidos em memória."""
from __future__ import annotations
import threading, time, logging
from collections import defaultdict
from .db import sql, T

log = logging.getLogger("atl.meta")
_lock = threading.Lock()
M: dict = {}


def load(force: bool = False):
    with _lock:
        if M and not force and time.time() - M.get("_ts", 0) < 600:
            return M
        t0 = time.time()
        d = {}
        d["instalacao"] = {r["instalacao_id"]: r for r in sql(f"SELECT * FROM {T('instalacao')}")}
        d["fluxo_instalacao"] = sql(f"SELECT * FROM {T('fluxo_instalacao')}")
        d["equipamento"] = {r["equipamento_id"]: r for r in sql(f"SELECT * FROM {T('equipamento')}")}
        d["fluxo_equipamento"] = sql(f"SELECT * FROM {T('fluxo_equipamento')}")
        d["componente"] = {r["componente_id"]: r for r in sql(f"SELECT * FROM {T('componente')}")}
        d["tag"] = {r["tag_id"]: r for r in sql(f"SELECT * FROM {T('tag_scada')}")}
        d["ordem"] = sql(f"""SELECT ordem_id, tipo_ordem, descricao_tipo, equipamento_id, componente_id, descricao, status_sistema,
                               prioridade, CAST(data_planejada AS STRING) data_planejada, CAST(data_conclusao AS STRING) data_conclusao,
                               centro_trabalho, custo_estimado_rs, nota_id, atrasada
                             FROM {T('ordem_servico')}
                             WHERE status_sistema <> 'ENCE' OR data_planejada >= date_sub(current_date(), 120)""")
        d["nota"] = sql(f"SELECT *, CAST(data_nota AS STRING) data_nota_s FROM {T('nota_manutencao')}")
        d["material"] = {r["material_id"]: r for r in sql(f"SELECT * FROM {T('material')}")}
        d["estoque"] = sql(f"SELECT * FROM {T('estoque')}")
        d["centro"] = {r["centro"]: r for r in sql(f"SELECT * FROM {T('centro_logistico')}")}
        d["documento"] = sql(f"SELECT *, CAST(data_emissao AS STRING) data_emissao_s FROM {T('documento')}")
        d["cliente"] = sql(f"SELECT * FROM {T('cliente_critico')}")
        d["contrato"] = sql(f"SELECT * FROM {T('contrato_gas')}")
        d["producao"] = sql(f"""SELECT instalacao_id, producao_boe, plano_boe FROM {T('producao_diaria')}
                                QUALIFY row_number() OVER (PARTITION BY instalacao_id ORDER BY data DESC) = 1""")
        d["despacho"] = sql(f"""SELECT equipamento_id, mw_despachado, mw_gerado, pld_rs_mwh FROM {T('despacho_ons')}
                                QUALIFY row_number() OVER (PARTITION BY equipamento_id ORDER BY ts_hora DESC) = 1""")
        # índices
        d["tags_por_comp"] = defaultdict(list)
        for t in d["tag"].values():
            d["tags_por_comp"][t["componente_id"]].append(t)
        d["comp_por_eq"] = defaultdict(list)
        for c in d["componente"].values():
            d["comp_por_eq"][c["equipamento_id"]].append(c)
        d["eq_por_inst"] = defaultdict(list)
        for e in d["equipamento"].values():
            d["eq_por_inst"][e["instalacao_id"]].append(e["equipamento_id"])
        d["_ts"] = time.time()
        M.clear()
        M.update(d)
        log.info("metadados carregados em %.1fs (%d tags)", time.time() - t0, len(d["tag"]))
        return M
