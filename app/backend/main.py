# -*- coding: utf-8 -*-
"""Sala de Controle Inteligente — API FastAPI + frontend estático (Databricks App). Dados de exemplo: Atlântica Energia (fictícia)."""
from __future__ import annotations
import os, logging, threading
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(name)s %(levelname)s %(message)s")
from .db import pg_available, pg_init, cache
from .meta import load as meta
from .simulator import SIM
from . import live, graph, agents, genie

log = logging.getLogger("atl.api")
app = FastAPI(title="Sala de Controle Atlântica")
DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


@app.on_event("startup")
def _startup():
    if os.getenv("SALA_SEM_AQUECIMENTO"):      # testes locais, sem workspace
        return
    from . import atualizador
    atualizador.iniciar()

    def warm():
        try:
            meta()
            if pg_available():
                pg_init()
        except Exception as e:
            log.exception("warmup falhou: %s", e)
    threading.Thread(target=warm, daemon=True).start()


@app.on_event("shutdown")
def _shutdown():
    SIM.close()


@app.middleware("http")
async def _touch(request: Request, call_next):
    if request.url.path.startswith("/api/") and not request.url.path.startswith("/api/simulador/parar"):
        SIM.tocar()
    return await call_next(request)


@app.exception_handler(Exception)
async def _err(request: Request, exc: Exception):
    log.exception("erro em %s", request.url.path)
    return JSONResponse(status_code=500, content={"erro": str(exc)[:500]})


# ------------------------------------------------------------------ overview
def _overview():
    m, est = meta(), live.estado()
    st = est["tags"]
    se = live.sev_equipamentos(st)
    v = lambda tid, d=0.0: (st.get(tid) or {}).get("valor") if (st.get(tid) or {}).get("valor") is not None else d
    insts, kp = [], {}
    prod_tot = plano_tot = gas_tot = mw_tot = 0.0
    carga_max = 0.0
    for iid, i in m["instalacao"].items():
        eqs = m["eq_por_inst"].get(iid, [])
        risco = max([live.risco_equipamento(e, st) for e in eqs] or [0])
        sev = max([se.get(e, 0) for e in eqs] or [0])
        if i["tipo"] == "CAMPO":
            p = next((x for x in m["producao"] if x["instalacao_id"] == iid), {"producao_boe": 0, "plano_boe": 0})
            ajuste = sum(v(f"{iid}.{e}.VAZ.CABECA_POCO", 2600) - 2600 for e in eqs)
            val = round(p["producao_boe"] + ajuste)
            prod_tot += val
            plano_tot += p["plano_boe"]
            kpi = {"label": "Produção", "valor": val, "unidade": "boe/d"}
        elif i["tipo"] == "ECOMP":
            val = round(sum(v(f"{iid}.{e}.VAZAO.SKID", 2.3) for e in eqs), 2)
            gas_tot += val
            kpi = {"label": "Gás comprimido", "valor": val, "unidade": "MMm³/d"}
        elif i["tipo"] == "UTE":
            val = round(sum(v(f"{iid}.{e}.MW.GERADOR", 0) for e in eqs), 1)
            mw_tot += val
            kpi = {"label": "Geração", "valor": val, "unidade": "MW"}
        else:
            val = round(max([v(f"{iid}.{e}.CARG.TANQUE", 0) for e in eqs] or [0]), 1)
            carga_max = max(carga_max, val)
            kpi = {"label": "Carga máx.", "valor": val, "unidade": "%"}
        insts.append({"id": iid, "nome": i["nome"], "tipo": i["tipo"], "segmento": i["segmento"], "risco": risco,
                      "severidade": sev, "kpi": kpi, "equipamentos": eqs, "lat": i["lat"], "lon": i["lon"]})
    desp = sum(d["mw_despachado"] for d in m["despacho"])
    return {"ts": est["ts"], "fonte": est["fonte"],
            "kpis": {"producao_boe_d": round(prod_tot), "plano_boe_d": round(plano_tot), "gas_entregue_mm3_d": round(gas_tot, 2),
                     "mw_gerado": round(mw_tot, 1), "mw_despachado": desp, "pld_rs_mwh": agents.pld_atual(),
                     "carga_max_pct": carga_max, "ativos_em_alarme": sum(1 for s in se.values() if s >= 2)},
            "instalacoes": insts,
            "fluxos": [{"origem": f["origem_instalacao_id"], "destino": f["destino_instalacao_id"], "tipo": f["tipo_fluxo"]}
                       for f in m["fluxo_instalacao"]]}


@app.get("/api/overview")
def overview():
    return cache.get("overview", 2.0, _overview)


@app.get("/api/equipamentos")
def equipamentos():
    m, st = meta(), live.estado()["tags"]
    se = live.sev_equipamentos(st)
    return [{"id": e, "nome": r["nome"], "classe": r["classe"], "instalacao_id": r["instalacao_id"], "severidade": se.get(e, 0),
             "risco": live.risco_equipamento(e, st)} for e, r in m["equipamento"].items()]


def _ordens(eid=None, cid=None):
    m = meta()
    os_ = [o for o in m["ordem"] if (eid is None or o["equipamento_id"] == eid) and (cid is None or o.get("componente_id") == cid)]
    os_.sort(key=lambda o: (o["status_sistema"] == "ENCE", o["data_planejada"] or ""), reverse=False)
    abertas = [o for o in os_ if o["status_sistema"] != "ENCE"]
    hist = sorted([o for o in os_ if o["status_sistema"] == "ENCE"], key=lambda o: o["data_planejada"], reverse=True)[:5]
    return abertas + hist


@app.get("/api/equipamentos/{eid}")
def equipamento(eid: str):
    m = meta()
    if eid not in m["equipamento"]:
        raise HTTPException(404, "equipamento não encontrado")
    e, st = m["equipamento"][eid], live.estado()["tags"]
    sc = live.sev_componentes(st)
    comps = []
    for c in m["comp_por_eq"][eid]:
        tags = [{"tag_id": t["tag_id"], "grandeza": t["grandeza"], "unidade": t["unidade"], "valor": (st.get(t["tag_id"]) or {}).get("valor"),
                 "limite_alarme": t["limite_alarme"], "limite_trip": t["limite_trip"], "direcao": t["direcao_limite"],
                 "severidade": (st.get(t["tag_id"]) or {}).get("severidade", 0)} for t in m["tags_por_comp"][c["componente_id"]]]
        comps.append({"id": c["componente_id"], "nome": c["nome"], "tipo": c["tipo"], "posicao_3d": c["posicao_3d"],
                      "severidade": sc.get(c["componente_id"], 0), "material_id": c.get("material_id"), "tags": tags})
    docs = [{"documento_id": d["documento_id"], "tipo": d["tipo_documento"], "titulo": d["titulo"], "componente_id": d["componente_id"]}
            for d in m["documento"] if d["equipamento_id"] == eid]
    return {"id": eid, "nome": e["nome"], "classe": e["classe"], "fabricante": e["fabricante"], "modelo": e["modelo"],
            "instalacao_id": e["instalacao_id"], "instalacao_nome": m["instalacao"][e["instalacao_id"]]["nome"],
            "criticidade": e["criticidade"], "numero_sap": e["numero_sap"], "ano_instalacao": e["ano_instalacao"],
            "severidade": live.sev_equipamentos(st).get(eid, 0), "risco": live.risco_equipamento(eid, st),
            "componentes": comps, "ordens": _ordens(eid), "documentos": docs}


@app.get("/api/live/{eid}")
def live_eq(eid: str):
    m, est = meta(), live.estado()
    tags = {t: s for t, s in est["tags"].items() if m["tag"].get(t, {}).get("equipamento_id") == eid}
    return {"ts": est["ts"], "fonte": est["fonte"], "tags": {t: {"valor": s["valor"], "severidade": s["severidade"]} for t, s in tags.items()},
            "componentes": live.sev_componentes(tags)}


@app.get("/api/tags/{tag_id}/trend")
def trend(tag_id: str, min: int = 60):
    t = meta()["tag"].get(tag_id)
    if not t:
        raise HTTPException(404, "tag não encontrado")
    pts = cache.get(f"trend:{tag_id}:{min}", 4.0, lambda: live.trend(tag_id, min))
    return {"tag_id": tag_id, "unidade": t["unidade"], "grandeza": t["grandeza"], "limite_alarme": t["limite_alarme"],
            "limite_trip": t["limite_trip"], "pontos": pts}


@app.get("/api/componentes/{cid}/contexto")
def contexto(cid: str):
    m = meta()
    c = m["componente"].get(cid)
    if not c:
        raise HTTPException(404, "componente não encontrado")
    mats = []
    if c.get("material_id"):
        mt = m["material"][c["material_id"]]
        mats.append({"material_id": mt["material_id"], "descricao": mt["descricao"], "lead_time_dias": mt["lead_time_dias"],
                     "preco_unitario_rs": mt["preco_unitario_rs"],
                     "estoque": [{"centro": s["centro"], "centro_nome": m["centro"][s["centro"]]["nome_centro"], "quantidade": s["quantidade"]}
                                 for s in m["estoque"] if s["material_id"] == mt["material_id"]]})
    docs = [{"documento_id": d["documento_id"], "tipo": d["tipo_documento"], "titulo": d["titulo"], "trecho": d["resumo"]}
            for d in m["documento"] if d["componente_id"] == cid or (d["equipamento_id"] == c["equipamento_id"] and not d["componente_id"])]
    return {"componente": {"id": cid, "nome": c["nome"], "equipamento_id": c["equipamento_id"]},
            "ordens": _ordens(c["equipamento_id"], cid) or _ordens(c["equipamento_id"])[:3], "materiais": mats, "documentos": docs}


# ------------------------------------------------------------------ grafo (OntoBricks)
@app.get("/api/grafo")
def grafo(foco: str | None = None, hops: int = 2):
    return graph.subgrafo(foco or graph.origem_padrao(), max(1, min(hops, 3)))


@app.get("/api/grafo/cascata")
def cascata(origem: str | None = None):
    return graph.cascata(origem)


@app.get("/api/padroes")
def padroes():
    """Seleções iniciais das telas, calculadas dos dados (nada fixo no frontend)."""
    def build():
        o = graph.origem_padrao()
        return {"origem": o, "sintoma": agents.sintoma_padrao() or o, "gemeo": o}
    return cache.get("padroes", 5.0, build)


# ------------------------------------------------------------------ simulador
@app.post("/api/simulador/iniciar")
def sim_iniciar():
    SIM.iniciar()
    return SIM.status()


@app.post("/api/simulador/parar")
def sim_parar():
    SIM.parar()
    return SIM.status()


@app.post("/api/simulador/retomar")
def sim_retomar():
    SIM.retomar()
    return SIM.status()


@app.post("/api/simulador/reset")
def sim_reset():
    SIM.reset()
    return SIM.status()


@app.get("/api/simulador/status")
def sim_status():
    return SIM.status()


# ------------------------------------------------------------------ agentes
class DiagIn(BaseModel):
    equipamento_id: str | None = None


@app.get("/api/agentes")
def agentes_painel():
    return cache.get("agentes", 3.0, agents.painel)


@app.post("/api/agentes/diagnostico")
def agentes_diag(body: DiagIn):
    return agents.diagnostico(body.equipamento_id or agents.sintoma_padrao())


@app.post("/api/acoes/{acao_id}/aprovar")
def aprovar(acao_id: str, request: Request):
    user = request.headers.get("x-forwarded-email") or request.headers.get("x-forwarded-preferred-username") or "operador"
    return agents.aprovar(acao_id, user)


# ------------------------------------------------------------------ genie + config
class GenieIn(BaseModel):
    pergunta: str
    conversation_id: str | None = None


@app.post("/api/genie/perguntar")
def genie_perguntar(body: GenieIn):
    return genie.perguntar(body.pergunta, body.conversation_id)


@app.get("/api/genie/config")
def genie_config():
    host = os.getenv("DATABRICKS_HOST", "")
    host = host if host.startswith("http") else f"https://{host}"
    sid = genie.space_id()
    return {"space_id": sid, "embed_url": "", "abrir_url": f"{host}/genie/rooms/{sid}" if sid else ""}


@app.get("/api/config")
def config():
    ob = os.getenv("ONTOBRICKS_URL", "").strip()
    return {"ontobricks_url": "" if ob in ("", "__unset__") else ob, "grafo_fonte": "ontobricks" if graph.TRIPLESTORE else "unity-catalog",
            "lakebase": pg_available(), "modelo_llm": agents.LLM, "zerobus_tabela": os.getenv("ZEROBUS_TABLE_NAME", "")}


@app.post("/api/admin/recarregar")
def recarregar():
    meta(force=True)
    cache._d.clear()
    return {"ok": True}


@app.get("/api/health")
def health():
    from . import atualizador
    return {"ok": True, "simulador": SIM.status(), "lakebase": pg_available(),
            "pipeline": {"id": atualizador.PIPELINE_ID, **atualizador.estado}}


# ------------------------------------------------------------------ frontend
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        f = DIST / full_path
        if full_path and f.is_file():
            return FileResponse(f)
        return FileResponse(DIST / "index.html")
