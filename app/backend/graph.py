# -*- coding: utf-8 -*-
"""Grafo OT · ET · IT da Atlântica.

Fonte preferida: o triple store materializado pelo OntoBricks (view Delta no UC, colunas subject/predicate/object),
configurado em ONTOBRICKS_TRIPLESTORE. Se não houver, o grafo é montado das mesmas tabelas do UC com as mesmas
classes/predicados da ontologia (fallback para a demo nunca quebrar)."""
from __future__ import annotations
import os, re, logging
from collections import defaultdict, deque
from .db import sql, cache
from .meta import load as meta
from . import live

log = logging.getLogger("atl.graph")
TRIPLESTORE = os.getenv("ONTOBRICKS_TRIPLESTORE", "").strip().replace("__unset__", "")   # view do OntoBricks (opcional)
DOMINIO = {"Instalacao": "OT", "Equipamento": "OT", "Componente": "OT", "Tag": "OT", "Documento": "ET",
           "OrdemServico": "IT", "NotaManutencao": "IT", "Material": "IT", "CentroLogistico": "IT",
           "ContratoGas": "NEG", "Despacho": "NEG", "ClienteCritico": "NEG"}


def _build_from_meta():
    m = meta()
    nodes, links = {}, []

    def node(i, label, classe, **kw):
        nodes[i] = {"id": i, "label": label, "classe": classe, "dominio": DOMINIO[classe], **kw}

    def link(a, b, p, **kw):
        if a in nodes and b in nodes:
            links.append({"source": a, "target": b, "predicado": p, **kw})

    for i in m["instalacao"].values():
        node(i["instalacao_id"], i["nome"], "Instalacao", descricao=f"{i['nome']} — {i['segmento']}")
    for e in m["equipamento"].values():
        node(e["equipamento_id"], e["nome"], "Equipamento", descricao=f"{e['nome']} ({e['fabricante']} {e['modelo']})")
    for c in m["componente"].values():
        node(c["componente_id"], f"{c['nome']} · {c['equipamento_id']}", "Componente")
    for t in m["tag"].values():
        node(t["tag_id"], f"{t['grandeza']} · {t['equipamento_id']}", "Tag", unidade=t["unidade"])
    for d in m["documento"]:
        node(d["documento_id"], d["titulo"], "Documento", descricao=d["resumo"][:220])
    for o in m["ordem"]:
        if o["status_sistema"] != "ENCE" or o["ordem_id"] in ("4000131",):
            node(o["ordem_id"], f"OS {o['ordem_id']} — {o['descricao']}", "OrdemServico",
                 descricao=f"{o['tipo_ordem']} {o['descricao']} · planejada {o['data_planejada']}"
                           + (" · ATRASADA" if o.get("atrasada") else ""), atrasada=bool(o.get("atrasada")))
    for n in m["nota"]:
        node(n["nota_id"], f"Nota {n['nota_id']} — {n['descricao'][:40]}", "NotaManutencao")
    for mt in m["material"].values():
        node(mt["material_id"], f"{mt['material_id']} — {mt['descricao']}", "Material")
    for c in m["centro"].values():
        node(c["centro"], c["nome_centro"], "CentroLogistico")
    for ct in m["contrato"]:
        node(ct["contrato_id"], f"Contrato {ct['contrato_id']}", "ContratoGas")
    for dp in m["despacho"]:
        node(f"DESP-{dp['equipamento_id']}", f"Despacho ONS {dp['equipamento_id']}", "Despacho")
    for cl in m["cliente"]:
        node(cl["cliente_id"], cl["nome"], "ClienteCritico", descricao=f"{cl['tipo_cliente']} · {cl['unidades_consumidoras']} UC")

    for e in m["equipamento"].values():
        link(e["equipamento_id"], e["instalacao_id"], "instaladoEm")
    for f in m["fluxo_instalacao"]:
        link(f["origem_instalacao_id"], f["destino_instalacao_id"], "alimentaGas" if f["tipo_fluxo"] == "gas" else "alimentaEnergia")
    for f in m["fluxo_equipamento"]:
        link(f["origem_equipamento_id"], f["destino_equipamento_id"], "alimentaGas" if f["tipo_fluxo"] == "gas" else "alimentaEnergia")
    for c in m["componente"].values():
        link(c["componente_id"], c["equipamento_id"], "componenteDe")
        if c.get("material_id"):
            link(c["componente_id"], c["material_id"], "usaMaterial")
    for t in m["tag"].values():
        link(t["tag_id"], t["componente_id"], "mede")
    for d in m["documento"]:
        link(d["documento_id"], d["componente_id"] or d["equipamento_id"], "documenta")
    for o in m["ordem"]:
        if o["ordem_id"] in nodes:
            link(o["equipamento_id"], o["ordem_id"], "possuiOrdem")
            if o.get("componente_id"):
                link(o["ordem_id"], o["componente_id"], "atuaEm")
            if o.get("nota_id"):
                link(o["nota_id"], o["ordem_id"], "originou")
    for n in m["nota"]:
        link(n["nota_id"], n["equipamento_id"], "relataSintomaEm")
    for s in m["estoque"]:
        if s["quantidade"] > 0:
            link(s["material_id"], s["centro"], "estoqueEm", quantidade=s["quantidade"])
    for ct in m["contrato"]:
        link(ct["origem_instalacao_id"], ct["contrato_id"], "forneceVia")
        if ct["destino"] in nodes:
            link(ct["contrato_id"], ct["destino"], "atende")
    for dp in m["despacho"]:
        link(dp["equipamento_id"], f"DESP-{dp['equipamento_id']}", "despachadoPor")
    for cl in m["cliente"]:
        link(cl["equipamento_id"], cl["cliente_id"], "atende")
    return nodes, links, "unity-catalog"


def _dominio(cls: str) -> str:
    if cls in DOMINIO:
        return DOMINIO[cls]
    c = cls.lower()
    for keys, dom in ((("document", "manual", "laudo", "pid", "procedimento"), "ET"),
                      (("ordem", "nota", "material", "estoque", "centro", "sap"), "IT"),
                      (("contrato", "despacho", "producao", "cliente"), "NEG")):
        if any(k in c for k in keys):
            return dom
    return "OT"


def _build_from_ontobricks():
    """Lê o triple store do OntoBricks. URIs → id de negócio pelo último segmento; rdf:type → classe."""
    rows = sql(f"SELECT subject, predicate, object FROM {TRIPLESTORE}")
    tail = lambda u: re.split(r"[/#]", u.rstrip("/"))[-1]
    types, labels, edges = {}, {}, []
    subjects = {r["subject"] for r in rows}
    for r in rows:
        s, p, o = r["subject"], r["predicate"], r["object"]
        pt = tail(p)
        if pt == "type":
            types[s] = tail(o)
        elif pt in ("label", "prefLabel", "name"):
            labels[s] = o
        elif o in subjects:
            edges.append((s, o, pt))
    nodes = {}
    for s, cls in types.items():
        cls_n = {"Ordem": "OrdemServico", "OrdemDeServico": "OrdemServico", "Centro": "CentroLogistico",
                 "TagScada": "Tag", "TagSCADA": "Tag", "Nota": "NotaManutencao"}.get(cls, cls)
        i = tail(s)
        nodes[i] = {"id": i, "label": labels.get(s, i), "classe": cls_n, "dominio": _dominio(cls_n), "uri": s}
    links = [{"source": tail(a), "target": tail(b), "predicado": p} for a, b, p in edges if tail(a) in nodes and tail(b) in nodes]
    return nodes, links, "ontobricks"


def grafo_completo():
    def build():
        if TRIPLESTORE:
            try:
                n, l, src = _build_from_ontobricks()
                if len(n) > 50:
                    return n, l, src
            except Exception as e:
                log.warning("triple store do OntoBricks indisponível (%s); usando UC", e)
        return _build_from_meta()
    return cache.get("grafo", 300, build)


def _decorate(nodes: dict):
    st = live.estado()["tags"]
    sc, se = live.sev_componentes(st), live.sev_equipamentos(st)
    out = []
    for n in nodes.values():
        n = dict(n)
        if n["classe"] == "Tag" and n["id"] in st:
            n["severidade"] = st[n["id"]]["severidade"]
            n["valor"] = st[n["id"]]["valor"]
        elif n["classe"] == "Componente":
            n["severidade"] = sc.get(n["id"], 0)
        elif n["classe"] == "Equipamento":
            n["severidade"] = se.get(n["id"], 0)
        out.append(n)
    return out


def subgrafo(foco: str | None, hops: int = 2, limite: int = 320) -> dict:
    nodes, links, src = grafo_completo()
    if not foco or foco not in nodes:
        sel = set(nodes)
    else:
        adj = defaultdict(set)
        for l in links:
            adj[l["source"]].add(l["target"])
            adj[l["target"]].add(l["source"])
        sel, q = {foco}, deque([(foco, 0)])
        while q and len(sel) < limite:
            u, dpt = q.popleft()
            if dpt >= hops:
                continue
            # prioriza vizinhos não-tag para o grafo ficar legível
            for v in sorted(adj[u], key=lambda x: nodes[x]["classe"] == "Tag"):
                if v not in sel:
                    sel.add(v)
                    q.append((v, dpt + 1))
    sub = {k: nodes[k] for k in sel}
    ls = [l for l in links if l["source"] in sel and l["target"] in sel]
    return {"nodes": _decorate(sub), "links": ls, "fonte": src}


HOP_TXT = {
    "Tag": "O tag {label} está em {sev} no SCADA (valor {valor}).",
    "Componente": "O sinal vem do componente {label}.",
    "Equipamento": "Equipamento {label}.",
    "OrdemServico": "No SAP PM: {descricao}.",
    "Material": "O reparo exige o material {label}.",
    "CentroLogistico": "Estoque disponível em {label}.",
    "ClienteCritico": "Na ponta, {label} depende desse transformador.",
}
SEV = {0: "normal", 1: "atenção", 2: "alarme", 3: "trip"}


def cascata(origem: str = "C-201") -> dict:
    ramos = {
        "C-201": [["ECOMP-SUL.C-201.VIB.MANCAL_LOA", "C-201.MANCAL_LOA", "C-201", "4000123", "C-201.SELO_SECO", "100045", "2300"],
                  ["C-201", "TG-01", "TR-07", "CLI-0091"]],
    }.get(origem, [[origem]])
    ids = []
    for r in ramos:
        for i in r:
            if i not in ids:
                ids.append(i)
    nodes, links, src = grafo_completo()
    keep = set(ids)
    for l in links:   # contexto de 1 salto dos nós da cascata (sem tags)
        for a, b in ((l["source"], l["target"]), (l["target"], l["source"])):
            if a in ids and nodes.get(b, {}).get("classe") not in ("Tag", None):
                keep.add(b)
    sub = _decorate({k: nodes[k] for k in keep if k in nodes})
    byid = {n["id"]: n for n in sub}
    extra = {"C-201": "O compressor C-201 (ECOMP Sul) comprime o gás que alimenta a turbina TG-01.",
             "TG-01": "Com menos pressão de gás, a TG-01 entra em derate e gera abaixo do despacho do ONS.",
             "TR-07": "A TG-01 alimenta a SE Barra, onde o TR-07 já opera perto do limite na onda de calor.",
             "2300": "A Base Macaé tem 1 selo seco em estoque — a Base Norte, mais próxima, tem zero."}
    for i in ids:
        n = byid.get(i)
        if not n:
            continue
        tpl = HOP_TXT.get(n["classe"], "{label}.")
        n["descricao"] = extra.get(i) or tpl.format(label=n["label"], sev=SEV.get(n.get("severidade", 0), "normal"),
                                                   valor=n.get("valor", "—"), descricao=n.get("descricao", n["label"]))
    ls = [l for l in links if l["source"] in keep and l["target"] in keep]
    return {"nodes": sub, "links": ls, "caminho": ids, "ramos": ramos, "fonte": src}
