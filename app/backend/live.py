# -*- coding: utf-8 -*-
"""Estado ao vivo dos tags: lê a bronze do Zerobus no Delta (≈5 s do edge até consultável) e calcula severidade.
Fallbacks (para a demo nunca ficar em branco): espelho em memória do simulador → último valor do histórico."""
from __future__ import annotations
import os, time, logging
from datetime import datetime, timezone
from .db import sql, cache, RAW, T
from typing import NamedTuple
from .meta import load as meta
from .simulator import SIM

log = logging.getLogger("atl.live")


class TagUC(NamedTuple):
    """Tag SCADA como está no Unity Catalog (tag_scada): limites de engenharia vêm dos dados, não do cenário."""
    tag_id: str
    equipamento_id: str
    componente_id: str
    nominal: float
    alarme: float | None
    trip: float | None
    direcao: str


def _tags() -> dict:
    def build():
        return {t["tag_id"]: TagUC(t["tag_id"], t["equipamento_id"], t["componente_id"], t.get("valor_nominal") or 0.0,
                                   t.get("limite_alarme"), t.get("limite_trip"), (t.get("direcao_limite") or "alto"))
                for t in meta()["tag"].values()}
    return cache.get("tags_uc", 600, build)


def severidade(tg: TagUC, v: float) -> int:
    """Mesma regra do pipeline (telemetria_ao_vivo.sql): 0 normal, 1 atenção, 2 alarme, 3 trip."""
    if tg.alarme is None or v is None:
        return 0
    if tg.direcao == "baixo":
        if tg.trip is not None and v <= tg.trip:
            return 3
        if v <= tg.alarme:
            return 2
        return 1 if v <= tg.alarme + (tg.nominal - tg.alarme) * 0.25 else 0
    if tg.trip is not None and v >= tg.trip:
        return 3
    if v >= tg.alarme:
        return 2
    return 1 if v >= tg.alarme - (tg.alarme - tg.nominal) * 0.25 else 0
FONTE = os.getenv("LIVE_FONTE", "auto")   # auto = Delta (Zerobus) com fallbacks; memoria = só o simulador local (testes)


def _from_delta():
    rows = sql(f"""SELECT tag_id, max_by(valor, ts) AS valor, CAST(max(ts) AS STRING) AS ts
                   FROM {RAW} WHERE ts > current_timestamp() - INTERVAL 45 SECONDS GROUP BY tag_id""")
    return {r["tag_id"]: (r["valor"], r["ts"]) for r in rows}


def _from_history():
    rows = sql(f"""SELECT tag_id, max_by(valor, ts) AS valor, CAST(max(ts) AS STRING) AS ts
                   FROM {T('leitura_minuto')} WHERE ts > current_timestamp() - INTERVAL 3 DAYS GROUP BY tag_id""")
    return {r["tag_id"]: (r["valor"], r["ts"]) for r in rows}


def estado() -> dict:
    """{tag_id: {"valor", "ts", "severidade"}} + fonte. Cache de 2 s compartilhado por todos os endpoints."""
    def build():
        TAGOBJ = _tags()
        fonte, vals = "delta", {}
        try:
            vals = {} if FONTE == "memoria" else _from_delta()
        except Exception as e:
            log.warning("delta indisponível: %s", e)
        if len(vals) < len(TAGOBJ) * 0.8 and SIM.ultimos and SIM.ligado:
            now = time.time()
            mem = {k: (v, datetime.fromtimestamp(t, timezone.utc).isoformat()) for k, (t, v) in SIM.ultimos.items()
                   if now - t < 30}
            if len(mem) > len(vals):
                vals, fonte = {**mem, **vals}, ("delta+memoria" if vals else "memoria")
        if len(vals) < len(TAGOBJ) * 0.8:
            hist = cache.get("hist_last", 120, _from_history)
            vals = {**hist, **vals}
            fonte = fonte if fonte != "delta" or len(vals) == 0 else "delta+historico"
            if not SIM.ligado:
                fonte = "historico"
        out = {}
        for tid, (v, ts) in vals.items():
            tg = TAGOBJ.get(tid)
            out[tid] = {"valor": v, "ts": ts, "severidade": severidade(tg, v) if tg and v is not None else 0}
        return {"tags": out, "fonte": fonte, "ts": datetime.now(timezone.utc).isoformat()}
    return cache.get("estado", 2.0, build)


def sev_componentes(tags: dict) -> dict:
    TAGOBJ = _tags()
    out = {}
    for tid, st in tags.items():
        tg = TAGOBJ.get(tid)
        if tg:
            out[tg.componente_id] = max(out.get(tg.componente_id, 0), st["severidade"])
    return out


def sev_equipamentos(tags: dict) -> dict:
    TAGOBJ = _tags()
    out = {}
    for tid, st in tags.items():
        tg = TAGOBJ.get(tid)
        if tg:
            out[tg.equipamento_id] = max(out.get(tg.equipamento_id, 0), st["severidade"])
    return out


def risco_equipamento(eid: str, tags: dict) -> float:
    """0..1: severidade máxima pesada + quanto os tags andaram em direção ao trip."""
    TAGOBJ = _tags()
    best = 0.0
    for tid, st in tags.items():
        tg = TAGOBJ.get(tid)
        if not tg or tg.equipamento_id != eid or tg.alarme is None or st["valor"] is None:
            continue
        lim = tg.trip if tg.trip is not None else tg.alarme
        span = (lim - tg.nominal) or 1e-9
        frac = (st["valor"] - tg.nominal) / span
        best = max(best, min(1.0, max(0.0, frac)))
    return round(best, 3)


def trend(tag_id: str, minutos: int = 60) -> list[dict]:
    minutos = max(5, min(int(minutos), 7 * 24 * 60))
    rows = sql(f"""SELECT CAST(ts AS STRING) ts, valor FROM (
                     SELECT ts, valor FROM {T('leitura_minuto')} WHERE tag_id = :tag AND ts > current_timestamp() - make_interval(0,0,0,0,0,:m,0)
                     UNION ALL
                     SELECT date_trunc('SECOND', ts) ts, avg(valor) valor FROM {RAW}
                       WHERE tag_id = :tag AND ts > current_timestamp() - make_interval(0,0,0,0,0,:m,0)
                       GROUP BY 1 ) ORDER BY ts""", {"tag": tag_id, "m": minutos})
    if len(rows) > 600:   # reduz para ~600 pontos
        step = len(rows) / 600
        rows = [rows[int(i * step)] for i in range(600)] + [rows[-1]]
    return rows
